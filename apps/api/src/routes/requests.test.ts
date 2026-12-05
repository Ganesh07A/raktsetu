import { describe, expect, it, beforeEach } from 'bun:test';
import { app } from '../index';
import { mockStore } from '../services/mock-store';
import { createDonorResponseToken, createDonorSessionToken } from '../services/donor-session';
import { eraktkoshProxy } from '../services/eraktkosh-proxy';
import { notificationOutbox } from '../services/notification-outbox';
import { requestService } from '../services/request-service';

describe('Blood Requests Lifecycle API (/api/v1/requests)', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    mockStore.reset();
    eraktkoshProxy.clearCache();
  });

  describe('POST / (Create Blood Request)', () => {
    it('returns 400 when patientName is missing or too short', async () => {
      const res = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'A+',
          patientName: 'A', // Too short
          hospitalName: 'AIIMS Delhi',
          latitude: 28.5672,
          longitude: 77.21,
        }),
      });

      expect(res.status).toBe(400);
      const json = (await res.json()) as { error: string };
      expect(json.error).toContain('Patient name must be at least 2 characters');
    });

    it('returns 400 when hospitalName is missing', async () => {
      const res = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'A+',
          patientName: 'Patient Name',
          hospitalName: '',
          latitude: 28.5672,
          longitude: 77.21,
        }),
      });

      expect(res.status).toBe(400);
      const json = (await res.json()) as { error: string };
      expect(json.error).toContain('Hospital name must be at least 2 characters');
    });

    it('returns 400 when blood group is invalid', async () => {
      const res = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'XYZ',
          patientName: 'Patient Name',
          hospitalName: 'AIIMS',
          latitude: 28.5672,
          longitude: 77.21,
        }),
      });

      expect(res.status).toBe(400);
      const json = (await res.json()) as { error: string };
      expect(json.error).toContain('Invalid blood group needed');
    });

    it('sets status to bank_found when institutional stock exists', async () => {
      const res = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'A+',
          unitsNeeded: 1, // AIIMS Delhi has 5 units of A+
          patientName: 'Geeta Devi',
          hospitalName: 'AIIMS New Delhi',
          latitude: 28.5672,
          longitude: 77.21,
          searchRadiusKm: 10,
        }),
      });

      expect(res.status).toBe(201);
      const json = (await res.json()) as {
        request: { id: string; status: string; fulfillmentSource: string };
        compatibleDonorsCount: number;
        notificationsSent: number;
      };

      expect(json.request.status).toBe('bank_found');
      expect(json.request.fulfillmentSource).toBe('blood_bank');
      expect(json.compatibleDonorsCount).toBe(0);
      expect(json.notificationsSent).toBe(0);
    });

    it('automatically cascades to donors when nearby banks have 0 units of requested blood group', async () => {
      const res = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'AB-', // Rare group with 0 stock in AIIMS & Safdarjung
          unitsNeeded: 3,
          patientName: 'Manoj Bajpayee',
          hospitalName: 'AIIMS New Delhi',
          latitude: 28.5672,
          longitude: 77.21,
          searchRadiusKm: 10,
        }),
      });

      expect(res.status).toBe(201);
      const json = (await res.json()) as {
        request: { id: string; status: string; bloodGroupNeeded: string };
        compatibleDonorsCount: number;
        notificationsSent: number;
      };

      expect(json.request.status).toBe('donors_notified');
      expect(json.compatibleDonorsCount).toBeGreaterThan(0);
      expect(json.notificationsSent).toBeGreaterThan(0);

      // Verify notifications were created
      const notifs = mockStore.getNotificationsForRequest(json.request.id);
      expect(notifs.length).toBe(json.notificationsSent);

      // Verify privacy: masked phone numbers stored in notifications
      for (const n of notifs) {
        expect((n as any).donorPhoneMasked).toContain('****');
      }

      // Verify push messages were queued
      const msgs = mockStore.getOutboundPushMessages();
      expect(msgs.some((m) => m.requestId === json.request.id)).toBe(true);
    });
  });

  describe('GET /:id and Waiting Room Flow', () => {
    it('returns 404 for nonexistent request ID', async () => {
      const res = await app.request('/api/v1/requests/nonexistent-id');
      expect(res.status).toBe(404);
    });

    it('keeps pending donor details private and unlocks contacts only after acceptance', async () => {
      // 1. Create cascading request
      const createRes = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'AB-',
          unitsNeeded: 1,
          patientName: 'Rameshwar Dayal',
          hospitalName: 'AIIMS New Delhi',
          latitude: 28.5672,
          longitude: 77.21,
          searchRadiusKm: 10,
        }),
      });
      const created = (await createRes.json()) as { request: { id: string }; requestViewToken?: string };
      const reqId = created.request.id;

      // 2. Initial state: No donor has accepted yet
      const initRes = await app.request(`/api/v1/requests/${reqId}`);
      expect(initRes.status).toBe(200);
      const initJson = (await initRes.json()) as {
        request: { status: string };
        acceptedDonors: unknown[];
        notifications: Array<{ id: string; status: string; donorId?: string; donorPhoneMasked?: string; donorName?: string }>;
      };
      expect(initJson.request.status).toBe('donors_notified');
      expect(initJson.acceptedDonors.length).toBe(0);
      expect(initJson.notifications.length).toBeGreaterThan(0);
      expect(initJson.notifications[0]!.status).toBe('sent');
      // Pending donor identity and contact details must remain private.
      expect(initJson.notifications[0]!.donorId).toBeUndefined();
      expect(initJson.notifications[0]!.donorPhoneMasked).toBeUndefined();
      expect(initJson.notifications[0]!.donorName).toBeUndefined();

      // 3. Donor accepts via deep link respond endpoint
      const respondRes = await app.request('/api/v1/push/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          responseToken: createDonorResponseToken(reqId, 'donor-amit-ab-neg'),
          action: 'accepted',
          responseNote: 'On my way to AIIMS, will arrive in 20 minutes',
        }),
      });
      expect(respondRes.status).toBe(200);

      // 4. Waiting room unlocks unmasked contact details after acceptance when authorized with viewToken
      const acceptedRes = await app.request(`/api/v1/requests/${reqId}`, {
        headers: { Authorization: `Bearer ${created.requestViewToken}` },
      });
      expect(acceptedRes.status).toBe(200);

      // Verify anonymous polling still gets empty acceptedDonors for privacy
      const anonRes = await app.request(`/api/v1/requests/${reqId}`);
      expect(anonRes.status).toBe(200);
      const anonJson = (await anonRes.json()) as { acceptedDonors: unknown[] };
      expect(anonJson.acceptedDonors.length).toBe(0);

      const acceptedJson = (await acceptedRes.json()) as {
        request: { status: string; fulfillmentSource: string };
        acceptedDonors: Array<{
          donorId: string;
          name: string;
          phone: string;
          directCallUrl: string;
        }>;
      };

      expect(acceptedJson.request.status).toBe('fulfilled');
      expect(acceptedJson.request.fulfillmentSource).toBe('donor');
      expect(acceptedJson.acceptedDonors.length).toBe(1);

      const donor = acceptedJson.acceptedDonors[0]!;
      expect(donor.donorId).toBe('donor-amit-ab-neg');
      expect(donor.phone).toBe('+919822233344');
      expect(donor.directCallUrl).toBe('tel:+919822233344');
    });

    it('donor decline marks notification declined without fulfilling request', async () => {
      // 1. Create cascading request
      const createRes = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'AB-',
          unitsNeeded: 1,
          patientName: 'Test Patient',
          hospitalName: 'AIIMS New Delhi',
          latitude: 28.5672,
          longitude: 77.21,
          searchRadiusKm: 10,
        }),
      });
      const created = (await createRes.json()) as { request: { id: string }; requestViewToken?: string };
      const reqId = created.request.id;

      // 2. Donor declines
      const respondRes = await app.request('/api/v1/push/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          responseToken: createDonorResponseToken(reqId, 'donor-amit-ab-neg'),
          action: 'declined',
          responseNote: 'Out of town',
        }),
      });
      expect(respondRes.status).toBe(200);

      // 3. Request should NOT be fulfilled
      const getRes = await app.request(`/api/v1/requests/${reqId}`);
      const getJson = (await getRes.json()) as {
        request: { status: string };
        notifications: Array<{ id: string; status: string }>;
      };

      expect(getJson.request.status).toBe('donors_notified');
      // More than one compatible donor can be notified (AB-, A-, B-, and O-).
      // The waiting-room API intentionally hides donor identity until acceptance.
      expect(getJson.notifications.some((notification) => notification.status === 'declined')).toBe(true);
      expect(getJson.notifications.every((notification) => !('donorId' in notification))).toBe(true);
    });
  });

  describe('Force Donor Cascade & 3-Hour Auto-Expiry (M1)', () => {
    it('sets expiresAt to 3 hours from createdAt on POST /', async () => {
      const res = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'A+',
          unitsNeeded: 1,
          patientName: 'Sita Ram',
          hospitalName: 'AIIMS New Delhi',
          latitude: 28.5672,
          longitude: 77.21,
          searchRadiusKm: 10,
        }),
      });

      expect(res.status).toBe(201);
      const json = (await res.json()) as {
        request: { createdAt: string; expiresAt: string };
      };

      const diffMs =
        new Date(json.request.expiresAt).getTime() - new Date(json.request.createdAt).getTime();
      expect(diffMs).toBe(3 * 60 * 60 * 1000);
    });

    it('cascades to compatible donors with forceDonorCascade: true even when bank stock exists', async () => {
      const res = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'A+',
          unitsNeeded: 1, // AIIMS Delhi has 5 units of A+
          patientName: 'Kiran Bedi',
          hospitalName: 'AIIMS New Delhi',
          latitude: 28.5672,
          longitude: 77.21,
          searchRadiusKm: 10,
          forceDonorCascade: true,
        }),
      });

      expect(res.status).toBe(201);
      const json = (await res.json()) as {
        request: {
          id: string;
          status: string;
          fulfillmentSource: string | null;
          matchedBankName: string | null;
          createdAt: string;
          expiresAt: string;
        };
        compatibleDonorsCount: number;
        notificationsSent: number;
      };

      expect(json.request.status).toBe('donors_notified');
      expect(json.request.fulfillmentSource).toBeNull();
      expect(json.request.matchedBankName).toBe('AIIMS Main Blood Bank');
      expect(json.compatibleDonorsCount).toBeGreaterThan(0);
      expect(json.notificationsSent).toBeGreaterThan(0);

      const diffMs =
        new Date(json.request.expiresAt).getTime() - new Date(json.request.createdAt).getTime();
      expect(diffMs).toBe(3 * 60 * 60 * 1000);

      const notifs = mockStore.getNotificationsForRequest(json.request.id);
      expect(notifs.length).toBe(json.notificationsSent);
      const msgs = mockStore.getOutboundPushMessages();
      expect(msgs.some((m) => m.requestId === json.request.id)).toBe(true);
    });

    it('auto-transitions expired non-terminal request to expired on GET /requests/:id and redacts acceptedDonors', async () => {
      const createRes = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'AB-',
          unitsNeeded: 1,
          patientName: 'Expired Read Patient',
          hospitalName: 'AIIMS New Delhi',
          latitude: 28.5672,
          longitude: 77.21,
          searchRadiusKm: 10,
        }),
      });
      expect(createRes.status).toBe(201);
      const created = (await createRes.json()) as {
        request: { id: string };
        requestViewToken: string;
      };
      const reqId = created.request.id;

      // Simulate expiry timestamp passing
      mockStore.updateRequest(reqId, {
        expiresAt: new Date(Date.now() - 5000).toISOString(),
      });

      const getRes = await app.request(`/api/v1/requests/${reqId}`, {
        headers: { Authorization: `Bearer ${created.requestViewToken}` },
      });
      expect(getRes.status).toBe(200);

      const getJson = (await getRes.json()) as {
        request: { status: string; fulfillmentSource: string | null };
        acceptedDonors: unknown[];
      };
      expect(getJson.request.status).toBe('expired');
      expect(getJson.request.fulfillmentSource).toBeNull();
      expect(getJson.acceptedDonors).toEqual([]);
      expect(mockStore.getRequest(reqId)?.status).toBe('expired');
    });

    it('rejects donor reply with 409 and persists expired status when expiresAt <= now', async () => {
      const createRes = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'AB-',
          unitsNeeded: 1,
          patientName: 'Expired Reply Patient',
          hospitalName: 'AIIMS New Delhi',
          latitude: 28.5672,
          longitude: 77.21,
          searchRadiusKm: 10,
        }),
      });
      expect(createRes.status).toBe(201);
      const created = (await createRes.json()) as { request: { id: string } };
      const reqId = created.request.id;

      // Move expiresAt into the past while status is still donors_notified
      mockStore.updateRequest(reqId, {
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      });

      const respondRes = await app.request('/api/v1/push/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          responseToken: createDonorResponseToken(reqId, 'donor-amit-ab-neg'),
          action: 'accepted',
        }),
      });

      expect(respondRes.status).toBe(409);
      const respondJson = (await respondRes.json()) as { error: string };
      expect(respondJson.error).toBe('Cannot respond to a expired request');
      expect(mockStore.getRequest(reqId)?.status).toBe('expired');
      expect(mockStore.getRequest(reqId)?.fulfillmentSource).toBeNull();
    });

    it('excludes expired requests from GET /donors/profile/:id pendingRequests and syncs expired status', async () => {
      const createRes = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'AB-',
          unitsNeeded: 1,
          patientName: 'Pending Expiry Patient',
          hospitalName: 'AIIMS New Delhi',
          latitude: 28.5672,
          longitude: 77.21,
          searchRadiusKm: 10,
        }),
      });
      expect(createRes.status).toBe(201);
      const created = (await createRes.json()) as { request: { id: string } };
      const reqId = created.request.id;

      const donorToken = createDonorSessionToken('donor-amit-ab-neg');
      const activeProfileRes = await app.request('/api/v1/donors/profile/donor-amit-ab-neg', {
        headers: { Authorization: `Bearer ${donorToken}` },
      });
      expect(activeProfileRes.status).toBe(200);
      const activeProfile = (await activeProfileRes.json()) as {
        pendingRequests: Array<{ requestId: string }>;
      };
      expect(activeProfile.pendingRequests.some((r) => r.requestId === reqId)).toBe(true);

      // Move expiresAt into the past
      mockStore.updateRequest(reqId, {
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      });

      const expiredProfileRes = await app.request('/api/v1/donors/profile/donor-amit-ab-neg', {
        headers: { Authorization: `Bearer ${donorToken}` },
      });
      expect(expiredProfileRes.status).toBe(200);
      const expiredProfile = (await expiredProfileRes.json()) as {
        pendingRequests: Array<{ requestId: string }>;
      };
      expect(expiredProfile.pendingRequests.some((r) => r.requestId === reqId)).toBe(false);
      expect(mockStore.getRequest(reqId)?.status).toBe('expired');
    });

    it('notificationOutbox processBatch and processClaimed suppress push dispatch for expired requests', async () => {
      const expiredReq1 = {
        id: 'req-outbox-expired-batch',
        requesterId: null,
        bloodGroupNeeded: 'O+' as const,
        componentType: 'whole_blood' as const,
        unitsNeeded: 1,
        patientName: 'Outbox Batch Patient',
        patientAge: null,
        emergencyType: 'surgery' as const,
        hospitalName: 'AIIMS New Delhi',
        latitude: 28.5672,
        longitude: 77.21,
        state: 'Delhi',
        district: 'South Delhi',
        searchRadiusKm: 10,
        status: 'donors_notified' as const,
        fulfillmentSource: null,
        createdAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      };
      await requestService.createRequest(expiredReq1);
      await requestService.recordNotification({
        id: `notif-${expiredReq1.id}-donor-amit-ab-neg`,
        requestId: expiredReq1.id,
        donorId: 'donor-amit-ab-neg',
        status: 'pending',
        donorName: 'Amit',
        donorBloodGroup: 'AB-',
        donorPhoneMasked: '+91 98****3344',
      });

      const pushBeforeBatch = mockStore.getOutboundPushMessages().length;
      const batchSummary = await notificationOutbox.processBatch({
        requestId: expiredReq1.id,
        bloodGroupNeeded: 'O+',
        donors: [
          {
            id: 'donor-amit-ab-neg',
            name: 'Amit',
            phone: '+919822233344',
            bloodGroup: 'AB-',
            distanceKm: 2,
          },
        ],
      });
      expect(batchSummary.cancelledCount).toBe(1);
      expect(batchSummary.sentCount).toBe(0);
      expect(mockStore.getOutboundPushMessages().length).toBe(pushBeforeBatch);
      expect(mockStore.getNotificationForDonorAndRequest(expiredReq1.id, 'donor-amit-ab-neg')?.status).toBe('cancelled');
      expect(mockStore.getRequest(expiredReq1.id)?.status).toBe('expired');

      // Also verify claimBatch + processClaimed path
      const expiredReq2 = {
        ...expiredReq1,
        id: 'req-outbox-expired-claimed',
      };
      await requestService.createRequest(expiredReq2);
      await requestService.recordNotification({
        id: `notif-${expiredReq2.id}-donor-amit-ab-neg`,
        requestId: expiredReq2.id,
        donorId: 'donor-amit-ab-neg',
        status: 'pending',
        donorName: 'Amit',
        donorBloodGroup: 'AB-',
        donorPhoneMasked: '+91 98****3344',
      });

      const pushBeforeClaim = mockStore.getOutboundPushMessages().length;
      const claimedSummary = await notificationOutbox.processNextBatch('test-worker', 10);
      expect(claimedSummary.cancelledCount).toBe(1);
      expect(claimedSummary.sentCount).toBe(0);
      expect(mockStore.getOutboundPushMessages().length).toBe(pushBeforeClaim);
      expect(mockStore.getNotificationForDonorAndRequest(expiredReq2.id, 'donor-amit-ab-neg')?.status).toBe('cancelled');
      expect(mockStore.getRequest(expiredReq2.id)?.status).toBe('expired');
    });

    it('does not overwrite terminal fulfilled request status when expiresAt passes', async () => {
      const createRes = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'AB-',
          unitsNeeded: 1,
          patientName: 'Fulfilled Patient',
          hospitalName: 'AIIMS New Delhi',
          latitude: 28.5672,
          longitude: 77.21,
          searchRadiusKm: 10,
        }),
      });
      const created = (await createRes.json()) as {
        request: { id: string };
        requestViewToken: string;
      };
      const reqId = created.request.id;

      const respondRes = await app.request('/api/v1/push/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          responseToken: createDonorResponseToken(reqId, 'donor-amit-ab-neg'),
          action: 'accepted',
        }),
      });
      expect(respondRes.status).toBe(200);

      // Even after 3h expiresAt passes, terminal 'fulfilled' remains 'fulfilled'
      mockStore.updateRequest(reqId, {
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      });

      const getRes = await app.request(`/api/v1/requests/${reqId}`, {
        headers: { Authorization: `Bearer ${created.requestViewToken}` },
      });
      expect(getRes.status).toBe(200);
      const getJson = (await getRes.json()) as {
        request: { status: string };
        acceptedDonors: unknown[];
      };
      expect(getJson.request.status).toBe('fulfilled');
      expect(getJson.acceptedDonors.length).toBe(1);
    });

    it('rejects non-boolean forceDonorCascade and cascades in Mumbai (KEM Hospital) when true', async () => {
      const badRes = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'B+',
          unitsNeeded: 1,
          patientName: 'Invalid Flag Patient',
          hospitalName: 'KEM Hospital',
          latitude: 19.0028,
          longitude: 72.8427,
          searchRadiusKm: 10,
          forceDonorCascade: 'true',
        }),
      });
      expect(badRes.status).toBe(400);

      const regRes = await app.request('/api/v1/donors/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Mumbai Regression Donor',
          phone: '+919820099887',
          bloodGroup: 'B+',
          latitude: 19.0035,
          longitude: 72.843,
          state: 'Maharashtra',
          district: 'Mumbai',
          preferredLanguage: 'en',
        }),
      });
      expect(regRes.status).toBe(201);
      const regJson = (await regRes.json()) as { donor: { id: string }; token: string };

      const pushRegRes = await app.request('/api/v1/push/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${regJson.token}`,
        },
        body: JSON.stringify({
          fcmToken: `test-token-${regJson.donor.id}-${'z'.repeat(40)}`,
        }),
      });
      expect(pushRegRes.status).toBe(200);

      const cascadeRes = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'B+',
          unitsNeeded: 1,
          patientName: 'KEM Cascade Patient',
          hospitalName: 'KEM Hospital',
          latitude: 19.0028,
          longitude: 72.8427,
          state: 'Maharashtra',
          district: 'Mumbai',
          searchRadiusKm: 10,
          forceDonorCascade: true,
        }),
      });
      expect(cascadeRes.status).toBe(201);
      const cascadeJson = (await cascadeRes.json()) as {
        request: {
          status: string;
          fulfillmentSource: string | null;
          matchedBankName: string | null;
          createdAt: string;
          expiresAt: string;
        };
        compatibleDonorsCount: number;
        notificationsSent: number;
      };
      expect(cascadeJson.request.status).toBe('donors_notified');
      expect(cascadeJson.request.fulfillmentSource).toBeNull();
      expect(cascadeJson.request.matchedBankName).toBe('KEM Hospital Blood Bank');
      expect(cascadeJson.compatibleDonorsCount).toBeGreaterThanOrEqual(1);
      expect(cascadeJson.notificationsSent).toBeGreaterThanOrEqual(1);
      expect(
        new Date(cascadeJson.request.expiresAt).getTime() -
          new Date(cascadeJson.request.createdAt).getTime()
      ).toBe(10_800_000);

      const bankOnlyRes = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'B+',
          unitsNeeded: 1,
          patientName: 'KEM Bank Only Patient',
          hospitalName: 'KEM Hospital',
          latitude: 19.0028,
          longitude: 72.8427,
          state: 'Maharashtra',
          district: 'Mumbai',
          searchRadiusKm: 10,
          forceDonorCascade: false,
        }),
      });
      expect(bankOnlyRes.status).toBe(201);
      const bankOnlyJson = (await bankOnlyRes.json()) as {
        request: { status: string; fulfillmentSource: string | null };
        notificationsSent: number;
      };
      expect(bankOnlyJson.request.status).toBe('bank_found');
      expect(bankOnlyJson.request.fulfillmentSource).toBe('blood_bank');
      expect(bankOnlyJson.notificationsSent).toBe(0);
    });

    it('enforces 1ms-past vs 10s-future expiry boundaries across bank_found, close, profile acceptedRequests, cancelled, and outbox', async () => {
      // 1. bank_found expires 1ms in the past
      const bankCreate = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'A+',
          unitsNeeded: 1,
          patientName: 'Bank Expiry Boundary',
          hospitalName: 'AIIMS New Delhi',
          latitude: 28.5672,
          longitude: 77.21,
          searchRadiusKm: 10,
        }),
      });
      const bankData = (await bankCreate.json()) as {
        request: { id: string };
        requestCloseToken: string;
      };
      mockStore.updateRequest(bankData.request.id, {
        expiresAt: new Date(Date.now() - 1).toISOString(),
      });
      const closeExpired = await app.request(`/api/v1/requests/${bankData.request.id}/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestCloseToken: bankData.requestCloseToken }),
      });
      expect(closeExpired.status).toBe(409);
      expect(mockStore.getRequest(bankData.request.id)?.status).toBe('expired');
      expect(mockStore.getRequest(bankData.request.id)?.fulfillmentSource).toBeNull();

      // 2. 10s in the future remains active and allows donor accept; acceptedRequests stays intact past expiresAt
      const activeCreate = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'AB-',
          unitsNeeded: 1,
          patientName: 'Future Boundary Patient',
          hospitalName: 'AIIMS New Delhi',
          latitude: 28.5672,
          longitude: 77.21,
          searchRadiusKm: 10,
        }),
      });
      const activeData = (await activeCreate.json()) as { request: { id: string } };
      mockStore.updateRequest(activeData.request.id, {
        expiresAt: new Date(Date.now() + 10_000).toISOString(),
      });
      const activeGet = await app.request(`/api/v1/requests/${activeData.request.id}`);
      const activeGetJson = (await activeGet.json()) as { request: { status: string } };
      expect(activeGetJson.request.status).toBe('donors_notified');

      const acceptRes = await app.request('/api/v1/push/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          responseToken: createDonorResponseToken(activeData.request.id, 'donor-amit-ab-neg'),
          action: 'accepted',
        }),
      });
      expect(acceptRes.status).toBe(200);

      // Even after expiresAt passes, acceptedRequests & public unauthenticated verification remain safe
      mockStore.updateRequest(activeData.request.id, {
        expiresAt: new Date(Date.now() - 1).toISOString(),
      });
      const donorToken = createDonorSessionToken('donor-amit-ab-neg');
      const profileRes = await app.request('/api/v1/donors/profile/donor-amit-ab-neg', {
        headers: { Authorization: `Bearer ${donorToken}` },
      });
      const profileJson = (await profileRes.json()) as {
        acceptedRequests: Array<{ requestId: string; requestStatus: string }>;
      };
      expect(
        profileJson.acceptedRequests.some(
          (r) => r.requestId === activeData.request.id && r.requestStatus === 'fulfilled'
        )
      ).toBe(true);

      // Unauthenticated GET (used by ?verify=certificate) exposes non-PII summary without leaking donor/patient PII
      const verifyGet = await app.request(`/api/v1/requests/${activeData.request.id}`);
      const verifyJson = (await verifyGet.json()) as {
        request: { status: string; patientName: string; hospitalName: string };
        acceptedDonors: unknown[];
      };
      expect(verifyJson.request.status).toBe('fulfilled');
      expect(verifyJson.request.patientName).toBe('F. (Emergency Patient)');
      expect(verifyJson.request.hospitalName).toBe('AIIMS New Delhi');
      expect(verifyJson.acceptedDonors).toEqual([]);

      // 3. Terminal cancelled status is NOT overwritten to expired when expiresAt passes
      const cancelCreate = await app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodGroupNeeded: 'AB-',
          unitsNeeded: 1,
          patientName: 'Cancelled Boundary Patient',
          hospitalName: 'AIIMS New Delhi',
          latitude: 28.5672,
          longitude: 77.21,
          searchRadiusKm: 10,
        }),
      });
      const cancelData = (await cancelCreate.json()) as {
        request: { id: string };
        requestCloseToken: string;
      };
      const closeOk = await app.request(`/api/v1/requests/${cancelData.request.id}/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestCloseToken: cancelData.requestCloseToken }),
      });
      expect(closeOk.status).toBe(200);
      mockStore.updateRequest(cancelData.request.id, {
        expiresAt: new Date(Date.now() - 1).toISOString(),
      });
      const cancelGet = await app.request(`/api/v1/requests/${cancelData.request.id}`);
      const cancelGetJson = (await cancelGet.json()) as { request: { status: string } };
      expect(cancelGetJson.request.status).toBe('cancelled');

      // 4. Outbox processBatch cancels expired request notifications even if donor has no push tokens
      const expiredNoTokenReqId = 'req-expired-no-push-token';
      await requestService.createRequest({
        id: expiredNoTokenReqId,
        requesterId: null,
        bloodGroupNeeded: 'A+',
        componentType: 'whole_blood',
        unitsNeeded: 1,
        patientName: 'Expired No Token',
        patientAge: null,
        emergencyType: 'surgery',
        hospitalName: 'AIIMS New Delhi',
        latitude: 28.5672,
        longitude: 77.21,
        state: 'Delhi',
        district: 'South Delhi',
        searchRadiusKm: 10,
        status: 'donors_notified',
        fulfillmentSource: null,
        createdAt: new Date(Date.now() - 10_800_005).toISOString(),
        expiresAt: new Date(Date.now() - 1).toISOString(),
      });
      await requestService.recordNotification({
        id: `notif-${expiredNoTokenReqId}-donor-manish-no-push-subscription`,
        requestId: expiredNoTokenReqId,
        donorId: 'donor-manish-no-push-subscription',
        status: 'pending',
        donorName: 'Manish',
        donorBloodGroup: 'A+',
        donorPhoneMasked: '+91 98****8899',
      });
      const outboxSummary = await notificationOutbox.processBatch({
        requestId: expiredNoTokenReqId,
        bloodGroupNeeded: 'A+',
        donors: [
          {
            id: 'donor-manish-no-push-subscription',
            name: 'Manish',
            phone: '+919877788899',
            bloodGroup: 'A+',
            distanceKm: 3,
          },
        ],
      });
      expect(outboxSummary.cancelledCount).toBe(1);
      expect(outboxSummary.failedCount).toBe(0);
    });

    it('notificationOutbox.processBatch cancels pending notification for missing request without dispatching push', async () => {
      const missingReqId = 'req-does-not-exist';
      await requestService.recordNotification({
        id: `notif-${missingReqId}-donor-amit-ab-neg`,
        requestId: missingReqId,
        donorId: 'donor-amit-ab-neg',
        status: 'pending',
        donorName: 'Amit',
        donorBloodGroup: 'AB-',
        donorPhoneMasked: '+91 98****3344',
      });

      const pushBefore = mockStore.getOutboundPushMessages().length;
      const summary = await notificationOutbox.processBatch({
        requestId: missingReqId,
        bloodGroupNeeded: 'AB-',
        donors: [
          {
            id: 'donor-amit-ab-neg',
            name: 'Amit',
            phone: '+919822233344',
            bloodGroup: 'AB-',
            distanceKm: 2,
          },
        ],
      });

      expect(summary.cancelledCount).toBe(1);
      expect(summary.sentCount).toBe(0);
      expect(summary.failedCount).toBe(0);
      expect(mockStore.getOutboundPushMessages().length).toBe(pushBefore);
      expect(
        mockStore.getNotificationForDonorAndRequest(missingReqId, 'donor-amit-ab-neg')?.status
      ).toBe('cancelled');
    });
  });
});
