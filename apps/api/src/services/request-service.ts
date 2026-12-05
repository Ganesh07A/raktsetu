import {
  db,
  bloodRequests,
  donorNotifications,
  donorPushSubscriptions,
  donorProfiles,
  users,
  eq,
  ne,
  and,
  or,
  gt,
  inArray,
  sql,
} from '@repo/db';
import {
  type BloodRequest,
  type DonorNotificationSummary,
  type AcceptedDonorContact,
  type NotificationStatus,
  type RequestStatus,
  type BloodGroup,
  type ComponentType,
  type EmergencyType,
  type RadiusPreset,
  haversineDistance,
} from '@repo/shared';
import { mockStore } from './mock-store';

export class RequestService {
  private isNonTerminalStatus(status: RequestStatus): boolean {
    return status === 'searching' || status === 'bank_found' || status === 'donors_notified';
  }

  private isRequestExpired(
    status: RequestStatus,
    expiresAt: Date | string | null | undefined,
    nowMs: number = Date.now()
  ): boolean {
    if (!this.isNonTerminalStatus(status)) return false;
    if (!expiresAt) return false;
    const expiresMs = expiresAt instanceof Date ? expiresAt.getTime() : new Date(expiresAt).getTime();
    return Number.isFinite(expiresMs) && expiresMs <= nowMs;
  }

  public isLiveDb(): boolean {
    if (Boolean(process.env.TEST_RUNNER || process.env.BUN_TEST || process.env.NODE_ENV === 'test')) {
      return Boolean(process.env.TEST_LIVE_DB === 'true' && process.env.DATABASE_URL);
    }
    return Boolean(
      process.env.DATABASE_URL &&
      db &&
      process.env.MOCK_SERVICES !== 'true'
    );
  }

  /**
   * Persist a new blood request
   */
  public async createRequest(request: BloodRequest): Promise<BloodRequest> {
    // 1. Persist to live PostgreSQL database if configured (fail-closed in production)
    if (this.isLiveDb()) {
      try {
        await db
          .insert(bloodRequests)
          .values({
            id: request.id,
            requesterId: request.requesterId ?? null,
            bloodGroupNeeded: request.bloodGroupNeeded,
            componentType: request.componentType,
            unitsNeeded: request.unitsNeeded,
            patientName: request.patientName,
            patientAge: request.patientAge ?? null,
            emergencyType: (request.emergencyType as any) ?? null,
            hospitalName: request.hospitalName,
            latitude: request.latitude,
            longitude: request.longitude,
            state: request.state ?? null,
            district: request.district ?? null,
            searchRadiusKm: request.searchRadiusKm,
            status: request.status,
            fulfillmentSource: (request.fulfillmentSource as any) ?? null,
            matchedBankId: request.matchedBankId ?? null,
            matchedBankName: request.matchedBankName ?? null,
            matchedBankPhone: request.matchedBankPhone ?? null,
            matchedBankAddress: request.matchedBankAddress ?? null,
            matchedBankDistanceKm: request.matchedBankDistanceKm ?? null,
            matchedBankProvenance: request.matchedBankProvenance ?? null,
            matchedBankVerificationStatus: request.matchedBankVerificationStatus ?? null,
            createdAt: request.createdAt ? new Date(request.createdAt) : new Date(),
            expiresAt: request.expiresAt ? new Date(request.expiresAt) : null,
          })
          .onConflictDoNothing();
      } catch (err) {
        console.error('[@repo/api] Error: Failed to persist blood request to live database:', err);
        throw new Error('DATABASE_PERSISTENCE_FAILED');
      }
    }

    // 2. Keep in-memory store in sync for fast lookup & test/mock mode
    mockStore.createRequest(request);

    return request;
  }

  /**
   * Persist a donor notification
   */
  public async recordNotification(notif: {
    id: string;
    requestId: string;
    donorId: string;
    pushMessageId?: string | null;
    status: NotificationStatus;
    donorName?: string;
    donorBloodGroup?: BloodGroup;
    donorPhoneMasked?: string;
    sentAt?: string;
  }): Promise<void> {
    // Sync with mock store
    mockStore.addNotification({
      id: notif.id,
      requestId: notif.requestId,
      donorId: notif.donorId,
      status: notif.status,
      donorName: notif.donorName,
      donorBloodGroup: notif.donorBloodGroup,
      donorPhoneMasked: notif.donorPhoneMasked,
      sentAt: notif.sentAt || new Date().toISOString(),
      respondedAt: null,
    });

    if (this.isLiveDb()) {
      try {
        await db
          .insert(donorNotifications)
          .values({
            id: notif.id,
            requestId: notif.requestId,
            donorId: notif.donorId,
            pushMessageId: notif.pushMessageId ?? null,
            status: notif.status,
            sentAt: notif.sentAt ? new Date(notif.sentAt) : new Date(),
          })
          .onConflictDoNothing();
      } catch (err) {
        console.warn('[@repo/api] Warning: Failed to persist notification to DB:', err);
      }
    }
  }

  /** List active web-push tokens registered by a donor. */
  public async getPushTokensForDonor(donorId: string): Promise<string[]> {
    if (!this.isLiveDb()) return mockStore.getPushTokensForDonor(donorId);
    const rows = await db.select({ token: donorPushSubscriptions.fcmToken })
      .from(donorPushSubscriptions)
      .where(eq(donorPushSubscriptions.donorId, donorId));
    return rows.map((row) => row.token);
  }

  public async updateNotificationDelivery(params: {
    requestId: string; donorId: string; status: NotificationStatus; pushMessageId?: string | null;
  }): Promise<void> {
    if (!this.isLiveDb()) {
      mockStore.setNotificationDelivery(params.requestId, params.donorId, params.status);
      return;
    }
    await db.update(donorNotifications)
      .set({ status: params.status, pushMessageId: params.pushMessageId ?? null })
      .where(and(
        eq(donorNotifications.requestId, params.requestId),
        eq(donorNotifications.donorId, params.donorId)
      ));
  }

  public async removePushSubscriptionToken(donorId: string, token: string): Promise<void> {
    if (!this.isLiveDb()) {
      mockStore.removePushSubscription(donorId, token);
      return;
    }
    await db.delete(donorPushSubscriptions).where(and(
      eq(donorPushSubscriptions.donorId, donorId),
      eq(donorPushSubscriptions.fcmToken, token)
    ));
  }

  /**
   * Handle donor reply (accept or decline) from a signed push action or authenticated donor session
   */
  public async handleDonorReply(
    requestId: string,
    donorId: string,
    action: 'accepted' | 'declined',
    note?: string
  ): Promise<{ success: boolean; duplicate?: boolean; requestStatus: RequestStatus }> {
    if (!this.isLiveDb()) {
      return mockStore.simulateDonorReply(requestId, donorId, action, note);
    }

    // Live DB Mode
    const respondedAt = new Date();
    let expiredToPersist = false;

    try {
      return await db.transaction(async (tx) => {
        // 1. Fetch request with row-level lock (FOR UPDATE)
        const dbReq = await tx
          .select()
          .from(bloodRequests)
          .where(eq(bloodRequests.id, requestId))
          .for('update')
          .limit(1);

        if (!dbReq[0]) {
          throw new Error(`Request not found: ${requestId}`);
        }

        const currentReqStatus = dbReq[0].status as RequestStatus;

        // Enforce runtime 3-hour expiry before accepting/declining
        if (this.isRequestExpired(currentReqStatus, dbReq[0].expiresAt, respondedAt.getTime())) {
          expiredToPersist = true;
          throw new Error('Cannot respond to a expired request');
        }

        // Reject responding to cancelled or expired requests
        if (currentReqStatus === 'cancelled' || currentReqStatus === 'expired') {
          throw new Error(`Cannot respond to a ${currentReqStatus} request`);
        }

        // 2. Fetch existing notification with row-level lock (FOR UPDATE)
        const existingNotif = await tx
          .select()
          .from(donorNotifications)
          .where(
            and(
              eq(donorNotifications.requestId, requestId),
              eq(donorNotifications.donorId, donorId)
            )
          )
          .for('update')
          .limit(1);

        if (!existingNotif[0]) {
          throw new Error(`Donor notification not found for request ${requestId} and donor ${donorId}`);
        }

        const notif = existingNotif[0];

        // Reject responding if notification itself is expired or failed
        if (notif.status === 'expired' || notif.status === 'failed') {
          throw new Error(`Cannot respond to a ${notif.status} notification`);
        }

        // 3. Duplicate check (idempotent)
        if (notif.status === action) {
          return {
            success: true,
            duplicate: true,
            requestStatus: currentReqStatus,
          };
        }

        const previousStatus = notif.status;

        // 4. Update notification row atomically and check affected rows
        const updatedRows = await tx
          .update(donorNotifications)
          .set({
            status: action,
            respondedAt,
            responseNote: note ?? null,
          })
          .where(
            and(
              eq(donorNotifications.requestId, requestId),
              eq(donorNotifications.donorId, donorId)
            )
          )
          .returning();

        if (updatedRows.length === 0) {
          throw new Error(`Failed to update donor notification: database update affected 0 rows`);
        }

        let newRequestStatus = currentReqStatus;

        // 5. State transitions for blood_requests with race protection
        if (action === 'accepted') {
          const updatedReqRows = await tx
            .update(bloodRequests)
            .set({
              status: 'fulfilled',
              fulfillmentSource: 'donor',
            })
            .where(
              and(
                eq(bloodRequests.id, requestId),
                ne(bloodRequests.status, 'cancelled'),
                ne(bloodRequests.status, 'expired')
              )
            )
            .returning();

          if (updatedReqRows.length === 0) {
            throw new Error(`Failed to fulfill request: request ${requestId} was cancelled or expired`);
          }
          newRequestStatus = 'fulfilled';
        } else if (action === 'declined') {
          // If donor previously accepted, revert request to donors_notified if no other accepted donors remain
          if (previousStatus === 'accepted') {
            const otherAccepted = await tx
              .select({ id: donorNotifications.id })
              .from(donorNotifications)
              .where(
                and(
                  eq(donorNotifications.requestId, requestId),
                  eq(donorNotifications.status, 'accepted'),
                  ne(donorNotifications.donorId, donorId)
                )
              );

            if (otherAccepted.length === 0 && currentReqStatus === 'fulfilled') {
              const revertedRows = await tx
                .update(bloodRequests)
                .set({
                  status: 'donors_notified',
                  fulfillmentSource: null,
                })
                .where(
                  and(
                    eq(bloodRequests.id, requestId),
                    eq(bloodRequests.status, 'fulfilled')
                  )
                )
                .returning();

              if (revertedRows.length > 0) {
                newRequestStatus = 'donors_notified';
              }
            }
          }
        }

        // Keep mockStore in sync for fallback
        try {
          mockStore.simulateDonorReply(requestId, donorId, action, note);
        } catch {
          // Ignore mock store sync failure
        }

        return {
          success: true,
          requestStatus: newRequestStatus,
        };
      });
    } catch (err) {
      if (expiredToPersist) {
        try {
          await db
            .update(bloodRequests)
            .set({ status: 'expired', fulfillmentSource: null })
            .where(
              and(
                eq(bloodRequests.id, requestId),
                inArray(bloodRequests.status, ['searching', 'bank_found', 'donors_notified'])
              )
            );
          mockStore.updateRequest(requestId, { status: 'expired', fulfillmentSource: null });
        } catch (expireErr) {
          console.warn('[@repo/api] Failed to persist expired status outside transaction:', expireErr);
        }
      }
      throw err;
    }
  }

  /** Close a seeker-owned search without overriding an already fulfilled request. */
  public async closeRequest(requestId: string): Promise<boolean> {
    if (!this.isLiveDb()) {
      mockStore.expireRequestIfNeeded(requestId);
      const existing = mockStore.getRequest(requestId);
      if (!existing || ['fulfilled', 'cancelled', 'expired'].includes(existing.status)) return false;
      return mockStore.updateRequest(requestId, {
        status: 'cancelled',
        fulfillmentSource: null,
      });
    }

    const updated = await db.update(bloodRequests)
      .set({ status: 'cancelled', fulfillmentSource: null })
      .where(and(
        eq(bloodRequests.id, requestId),
        ne(bloodRequests.status, 'fulfilled'),
        ne(bloodRequests.status, 'cancelled'),
        ne(bloodRequests.status, 'expired'),
        or(sql`${bloodRequests.expiresAt} IS NULL`, gt(bloodRequests.expiresAt, new Date()))
      ))
      .returning({ id: bloodRequests.id });

    if (updated.length > 0) {
      mockStore.updateRequest(requestId, {
        status: 'cancelled',
        fulfillmentSource: null,
      });
      return true;
    }
    return false;
  }

  /**
   * Update request status enforcing strict state machine transitions and terminal state protection.
   */
  public async updateRequestStatus(
    requestId: string,
    targetStatus: RequestStatus,
    fulfillmentSource?: string | null
  ): Promise<{ success: boolean; requestStatus?: RequestStatus; error?: string }> {
    const ALLOWED_TRANSITIONS: Record<RequestStatus, RequestStatus[]> = {
      searching: ['bank_found', 'donors_notified', 'cancelled', 'expired'],
      bank_found: ['donors_notified', 'fulfilled', 'cancelled', 'expired'],
      donors_notified: ['fulfilled', 'cancelled', 'expired'],
      fulfilled: ['donors_notified', 'cancelled'], // allow re-opening on decline or seeker-initiated close
      cancelled: [], // terminal
      expired: [], // terminal
    };

    if (!this.isLiveDb()) {
      mockStore.expireRequestIfNeeded(requestId);
      const existing = mockStore.getRequest(requestId);
      if (!existing) return { success: false, error: `Request ${requestId} not found` };

      const currentStatus = existing.status;
      if (currentStatus === targetStatus) {
        return { success: true, requestStatus: currentStatus };
      }
      const allowed = ALLOWED_TRANSITIONS[currentStatus] || [];
      if (!allowed.includes(targetStatus)) {
        return {
          success: false,
          error: `Illegal state transition from ${currentStatus} to ${targetStatus}`,
        };
      }
      existing.status = targetStatus;
      if (fulfillmentSource !== undefined) existing.fulfillmentSource = fulfillmentSource as any;
      return { success: true, requestStatus: targetStatus };
    }

    return await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(bloodRequests)
        .where(eq(bloodRequests.id, requestId))
        .for('update')
        .limit(1);

      if (!rows[0]) return { success: false, error: `Request ${requestId} not found` };

      let currentStatus = rows[0].status as RequestStatus;
      if (this.isRequestExpired(currentStatus, rows[0].expiresAt)) {
        await tx
          .update(bloodRequests)
          .set({ status: 'expired', fulfillmentSource: null })
          .where(eq(bloodRequests.id, requestId));
        mockStore.updateRequest(requestId, { status: 'expired', fulfillmentSource: null });
        currentStatus = 'expired';
      }

      if (currentStatus === targetStatus) {
        return { success: true, requestStatus: currentStatus };
      }

      const allowed = ALLOWED_TRANSITIONS[currentStatus] || [];
      if (!allowed.includes(targetStatus)) {
        return {
          success: false,
          error: `Illegal state transition from ${currentStatus} to ${targetStatus}`,
        };
      }

      const updated = await tx
        .update(bloodRequests)
        .set({
          status: targetStatus,
          ...(fulfillmentSource !== undefined ? { fulfillmentSource: fulfillmentSource as any } : {}),
        })
        .where(eq(bloodRequests.id, requestId))
        .returning();

      if (updated.length === 0) {
        return { success: false, error: `Failed to update status for request ${requestId}` };
      }

      mockStore.updateRequest(requestId, {
        status: targetStatus,
        ...(fulfillmentSource !== undefined ? { fulfillmentSource: fulfillmentSource as any } : {}),
      });

      return { success: true, requestStatus: targetStatus };
    });
  }

  /**
   * Fetch blood request and accepted donor contacts
   */
  public async getRequestWithDetails(id: string): Promise<{
    request: BloodRequest | null;
    notifications: DonorNotificationSummary[];
    acceptedDonors: AcceptedDonorContact[];
  } | null> {
    let request: BloodRequest | null = null;
    let notifications: DonorNotificationSummary[] = [];
    const acceptedDonors: AcceptedDonorContact[] = [];

    // Try live DB first
    if (this.isLiveDb()) {
      try {
        const rows = await db
          .select()
          .from(bloodRequests)
          .where(eq(bloodRequests.id, id))
          .limit(1);

        if (rows[0]) {
          const r = rows[0];
          request = {
            id: r.id,
            requesterId: r.requesterId,
            bloodGroupNeeded: r.bloodGroupNeeded as BloodGroup,
            componentType: r.componentType as ComponentType,
            unitsNeeded: r.unitsNeeded,
            patientName: r.patientName,
            patientAge: r.patientAge,
            emergencyType: r.emergencyType as EmergencyType,
            hospitalName: r.hospitalName,
            latitude: r.latitude,
            longitude: r.longitude,
            state: r.state,
            district: r.district,
            searchRadiusKm: r.searchRadiusKm as RadiusPreset,
            status: r.status as RequestStatus,
            fulfillmentSource: r.fulfillmentSource as any,
            matchedBankId: r.matchedBankId,
            matchedBankName: r.matchedBankName,
            matchedBankPhone: r.matchedBankPhone,
            matchedBankAddress: r.matchedBankAddress,
            matchedBankDistanceKm: r.matchedBankDistanceKm,
            matchedBankProvenance: r.matchedBankProvenance as any,
            matchedBankVerificationStatus: r.matchedBankVerificationStatus as any,
            createdAt: r.createdAt.toISOString(),
            expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
          };

          if (this.isRequestExpired(request.status, request.expiresAt)) {
            await db
              .update(bloodRequests)
              .set({ status: 'expired', fulfillmentSource: null })
              .where(
                and(
                  eq(bloodRequests.id, id),
                  inArray(bloodRequests.status, ['searching', 'bank_found', 'donors_notified'])
                )
              );
            request.status = 'expired';
            request.fulfillmentSource = null;
            mockStore.updateRequest(id, { status: 'expired', fulfillmentSource: null });
          }

          // Fetch notifications with donor details
          const notifRows = await db
            .select({
              id: donorNotifications.id,
              requestId: donorNotifications.requestId,
              donorId: donorNotifications.donorId,
              status: donorNotifications.status,
              sentAt: donorNotifications.sentAt,
              respondedAt: donorNotifications.respondedAt,
              donorName: users.name,
              donorPhone: users.phone,
              bloodGroup: donorProfiles.bloodGroup,
              latitude: donorProfiles.latitude,
              longitude: donorProfiles.longitude,
            })
            .from(donorNotifications)
            .leftJoin(donorProfiles, eq(donorNotifications.donorId, donorProfiles.id))
            .leftJoin(users, eq(donorProfiles.userId, users.id))
            .where(eq(donorNotifications.requestId, id));

          notifications = notifRows.map((n) => ({
            id: n.id,
            requestId: n.requestId,
            donorId: n.donorId,
            status: n.status as NotificationStatus,
            donorName: n.donorName ?? 'Volunteer Donor',
            donorBloodGroup: n.bloodGroup as BloodGroup,
            donorPhoneMasked: n.donorPhone
              ? n.donorPhone.replace(/(\+\d{2})(\d{2})\d{4}(\d{4})/, '$1 $2****$3')
              : undefined,
            sentAt: n.sentAt ? n.sentAt.toISOString() : new Date().toISOString(),
            respondedAt: n.respondedAt ? n.respondedAt.toISOString() : null,
          }));

          // Collect accepted donors (redacted for expired/cancelled requests)
          if (request.status !== 'expired' && request.status !== 'cancelled') {
            for (const n of notifRows) {
              if (n.status === 'accepted') {
                const dist =
                  n.latitude != null && n.longitude != null
                    ? haversineDistance(
                        request.latitude,
                        request.longitude,
                        n.latitude,
                        n.longitude
                      )
                    : 5;
                const donorName = n.donorName || 'Volunteer Donor';
                const donorPhone = n.donorPhone || '+919999999999';

                acceptedDonors.push({
                  donorId: n.donorId,
                  name: donorName,
                  phone: donorPhone,
                  bloodGroup: n.bloodGroup as BloodGroup,
                  distanceKm: dist,
                  respondedAt: n.respondedAt ? n.respondedAt.toISOString() : new Date().toISOString(),
                  directCallUrl: `tel:${donorPhone}`,
                });
              }
            }
          }
        }
      } catch (err) {
        console.error('[@repo/api] Error querying live DB for request:', err);
        return null;
      }
      return request ? { request, notifications, acceptedDonors } : null;
    }

    // Only fallback to mockStore when DB is NOT configured (mock / test mode)
    if (!request) {
      mockStore.expireRequestIfNeeded(id);
      request = mockStore.getRequest(id) || null;
      if (!request) return null;

      notifications = mockStore.getNotificationsForRequest(id);
      if (request.status !== 'expired' && request.status !== 'cancelled') {
        for (const n of notifications) {
          if (n.status === 'accepted') {
            const donor = mockStore.getDonorById(n.donorId);
            if (donor) {
              const dist = haversineDistance(
                request.latitude,
                request.longitude,
                donor.latitude,
                donor.longitude
              );
              const donorName = (donor as any).name || 'Volunteer Donor';
              const donorPhone = (donor as any).phone || '+919999999999';

              acceptedDonors.push({
                donorId: donor.id,
                name: donorName,
                phone: donorPhone,
                bloodGroup: donor.bloodGroup,
                distanceKm: dist,
                respondedAt: n.respondedAt || new Date().toISOString(),
                directCallUrl: `tel:${donorPhone}`,
              });
            }
          }
        }
      }
    }

    return { request, notifications, acceptedDonors };
  }
}

export const requestService = new RequestService();
