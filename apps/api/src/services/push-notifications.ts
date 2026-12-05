import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging, type Message } from 'firebase-admin/messaging';
import { existsSync, readFileSync } from 'node:fs';
import { mockStore } from './mock-store';
import { recordPushOutcome } from '../lib/telemetry';

export interface DonationPushParams {
  tokens: string[];
  requestId: string;
  responseToken: string;
  language?: 'en' | 'hi';
  bloodGroup: string;
  distanceKm: number;
}

export interface DonationPushResult {
  success: boolean;
  messageId: string | null;
  mode: 'live' | 'mock' | 'disabled';
  invalidTokens: string[];
}

function getMessagingClient() {
  if (process.env.MOCK_SERVICES === 'true' || process.env.NODE_ENV === 'test') return null;
  const existing = getApps()[0];
  if (existing) return getMessaging(existing);

  try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const googleCredsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.replace(/\\/g, '/');

    const options = raw
      ? (() => {
          const serviceAccount = JSON.parse(raw);
          if (serviceAccount.private_key) {
            serviceAccount.private_key = String(serviceAccount.private_key).replace(/\\n/g, '\n');
          }
          return { credential: cert(serviceAccount), ...(projectId ? { projectId } : {}) };
        })()
      : googleCredsPath
        ? (() => {
            try {
              if (existsSync(googleCredsPath)) {
                const creds = JSON.parse(readFileSync(googleCredsPath, 'utf8'));
                if (creds.private_key) {
                  creds.private_key = String(creds.private_key).replace(/\\n/g, '\n');
                }
                return { credential: cert(creds), ...(projectId ? { projectId } : {}) };
              }
            } catch (fsErr) {
              console.warn('[@repo/api] Direct credentials read warning:', fsErr);
            }
            return { credential: applicationDefault(), ...(projectId ? { projectId } : {}) };
          })()
        : null;

    if (!options) return null;
    return getMessaging(initializeApp(options));
  } catch (error) {
    console.error('[@repo/api] Firebase Admin initialization failed:', error);
    return null;
  }
}

export class PushNotificationService {
  async sendDonationRequest(params: DonationPushParams): Promise<DonationPushResult> {
    const tokens = [...new Set(params.tokens)].filter(Boolean);
    if (tokens.length === 0) {
      recordPushOutcome('no_tokens');
      return { success: false, messageId: null, mode: 'disabled', invalidTokens: [] };
    }

    const title = params.language === 'hi' ? 'आपकी मदद की ज़रूरत है!' : 'A patient needs your help!';
    const article = /^[AO]/i.test(params.bloodGroup) ? 'An' : 'A';
    const body = params.language === 'hi'
      ? `आपके निकट ${params.bloodGroup} रक्तदाता की तत्काल आवश्यकता है।`
      : `${article} ${params.bloodGroup} blood donor is urgently needed near your registered location.`;
    const responsePath =
      `/${params.language || 'en'}/donor/respond/${encodeURIComponent(params.requestId)}` +
      `?responseToken=${encodeURIComponent(params.responseToken)}`;
    const publicOrigin = process.env.PUBLIC_WEB_ORIGIN || 'https://raktsetu-six.vercel.app';
    const absoluteResponseUrl = `${publicOrigin.replace(/\/$/, '')}${responsePath}`;

    if (process.env.MOCK_SERVICES === 'true' || process.env.NODE_ENV === 'test') {
      const messageId = `mock-push-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      mockStore.recordOutboundPush({
        id: messageId,
        requestId: params.requestId,
        title,
        body,
        recipientCount: tokens.length,
        timestamp: new Date().toISOString(),
      });
      recordPushOutcome('sent', { mock: true });
      return { success: true, messageId, mode: 'mock', invalidTokens: [] };
    }

    const messaging = getMessagingClient();
    if (!messaging) {
      console.warn('[@repo/api] FCM is not configured; push notification was not sent.');
      recordPushOutcome('disabled', { error: 'FCM is not configured' });
      return { success: false, messageId: null, mode: 'disabled', invalidTokens: [] };
    }

    const invalidTokens: string[] = [];
    let firstError: string | undefined;
    let firstMessageId: string | null = null;
    let successCount = 0;
    for (let offset = 0; offset < tokens.length; offset += 500) {
      const batch = tokens.slice(offset, offset + 500);
      const messages: Message[] = batch.map((token) => ({
        token,
        notification: {
          title,
          body,
        },
        data: {
          title,
          body,
          requestId: params.requestId,
          responseToken: params.responseToken,
          language: params.language || 'en',
          responsePath,
          icon: '/icons/icon-192x192.png',
          tag: `blood-request-${params.requestId}`,
        },
        webpush: {
          headers: { TTL: '3600', Urgency: 'high' },
          notification: {
            title,
            body,
            icon: '/icons/icon-192x192.png',
            badge: '/icons/icon-192x192.png',
            tag: `blood-request-${params.requestId}`,
            requireInteraction: true,
            data: {
              responsePath,
              requestId: params.requestId,
              responseToken: params.responseToken,
            },
          },
          fcmOptions: {
            link: absoluteResponseUrl,
          },
        },
      }));

      try {
        const timeoutMs = Number(process.env.FCM_TIMEOUT_MS || 15000);
        let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(
            () => reject(new Error(`FCM batch send timed out after ${timeoutMs}ms`)),
            timeoutMs
          );
        });

        const result = await Promise.race([messaging.sendEach(messages), timeoutPromise]);
        if (timeoutHandle) clearTimeout(timeoutHandle);
        result.responses.forEach((response, index) => {
          if (response.success) {
            successCount += 1;
            firstMessageId ||= response.messageId || null;
            return;
          }
          firstError ??= response.error?.message || response.error?.code || 'unknown FCM error';
          const code = response.error?.code;
          if (
            code === 'messaging/registration-token-not-registered' ||
            code === 'messaging/invalid-registration-token'
          ) invalidTokens.push(batch[index]!);
        });
      } catch (error) {
        console.error('[@repo/api] FCM batch send failed:', error);
        firstError ??= error instanceof Error ? error.message : 'FCM batch send failed';
      }
    }

    recordPushOutcome(successCount > 0 ? 'sent' : 'failed', {
      error: firstError,
      invalidTokens: invalidTokens.length,
    });

    return {
      success: successCount > 0,
      messageId: firstMessageId,
      mode: 'live',
      invalidTokens,
    };
  }

  async sendDirectTestMessage(
    token: string,
    title: string,
    body: string,
    options?: {
      data?: Record<string, string>;
      actions?: Array<{ action: string; title: string }>;
      requireInteraction?: boolean;
    }
  ): Promise<{ success: boolean; messageId: string | null; error?: string }> {
    const messaging = getMessagingClient();
    if (!messaging) {
      return { success: false, messageId: null, error: 'FCM Messaging client is not initialized' };
    }
    try {
      const messageId = await messaging.send({
        token,
        notification: { title, body },
        data: {
          title,
          body,
          responsePath: '/en/donor/dashboard',
          ...(options?.data || {}),
        },
        webpush: {
          headers: { TTL: '3600', Urgency: 'high' },
          notification: {
            title,
            body,
            icon: '/icons/icon-192x192.png',
            badge: '/icons/icon-192x192.png',
            requireInteraction: options?.requireInteraction ?? true,
            actions: options?.actions,
            data: {
              responsePath: '/en/donor/dashboard',
              ...(options?.data || {}),
            },
          },
        },
      });
      return { success: true, messageId };
    } catch (err: any) {
      return { success: false, messageId: null, error: err?.message || String(err) };
    }
  }

  async sendOtpNotification(tokens: string[], otp: string, phone: string): Promise<boolean> {
    const validTokens = [...new Set(tokens)].filter(Boolean);
    if (validTokens.length === 0) return false;

    if (process.env.MOCK_SERVICES === 'true' || process.env.NODE_ENV === 'test') {
      return true;
    }

    const messaging = getMessagingClient();
    if (!messaging) return false;

    const title = '🩸 RaktSetu — Verification Code';
    const body = `Your 6-digit donor verification code is: ${otp}. Valid for 5 minutes.`;

    try {
      const messages: Message[] = validTokens.map((token) => ({
        token,
        notification: {
          title,
          body,
        },
        data: {
          type: 'otp_verification',
          otp,
          phone,
          title,
          body,
          tag: 'raktsetu-otp',
        },
        webpush: {
          headers: { TTL: '300', Urgency: 'high' },
          notification: {
            title,
            body,
            icon: '/icons/icon-192x192.png',
            badge: '/icons/icon-192x192.png',
            requireInteraction: true,
            tag: 'raktsetu-otp',
          },
        },
      }));

      await messaging.sendEach(messages);
      console.log(`[@repo/api] FCM OTP push sent to ${validTokens.length} device(s)`);
      return true;
    } catch (err) {
      console.warn('[@repo/api] Error dispatching OTP push notification:', err);
      return false;
    }
  }

  async sendCampReminder(params: {
    tokens: string[];
    campId: string;
    campName: string;
    campDate: string;
    startTime: string;
    address: string;
    language?: 'en' | 'hi';
  }): Promise<{ success: boolean; mode: 'live' | 'mock' | 'disabled' }> {
    const validTokens = [...new Set(params.tokens)].filter(Boolean);
    if (validTokens.length === 0) {
      return { success: false, mode: 'disabled' };
    }

    const title =
      params.language === 'hi'
        ? `रक्तदान शिविर अनुस्मारक: ${params.campName}`
        : `Blood Camp Reminder: ${params.campName}`;
    const body =
      params.language === 'hi'
        ? `${params.campDate} (${params.startTime}) • ${params.address}`
        : `${params.campDate} at ${params.startTime} • ${params.address}`;

    if (process.env.MOCK_SERVICES === 'true' || process.env.NODE_ENV === 'test') {
      mockStore.recordOutboundPush({
        id: `mock-camp-${Date.now()}`,
        requestId: params.campId,
        title,
        body,
        recipientCount: validTokens.length,
        timestamp: new Date().toISOString(),
      });
      return { success: true, mode: 'mock' };
    }

    const messaging = getMessagingClient();
    if (!messaging) {
      return { success: false, mode: 'disabled' };
    }

    try {
      const messages: Message[] = validTokens.map((token) => ({
        token,
        notification: { title, body },
        data: {
          type: 'camp_reminder',
          campId: params.campId,
          title,
          body,
          responsePath: `/${params.language || 'en'}/camps`,
          tag: `raktsetu-camp-${params.campId}`,
        },
        webpush: {
          headers: { TTL: '3600', Urgency: 'normal' },
          notification: {
            title,
            body,
            icon: '/icons/icon-192x192.png',
            badge: '/icons/icon-192x192.png',
            tag: `raktsetu-camp-${params.campId}`,
            data: { responsePath: `/${params.language || 'en'}/camps` },
          },
        },
      }));
      await messaging.sendEach(messages);
      return { success: true, mode: 'live' };
    } catch (err) {
      console.warn('[@repo/api] Error dispatching camp reminder push:', err);
      return { success: false, mode: 'disabled' };
    }
  }
}

export const pushNotificationService = new PushNotificationService();
