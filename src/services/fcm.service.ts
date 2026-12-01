import { App, ServiceAccount, cert, getApps, initializeApp } from 'firebase-admin/app';
import { MulticastMessage, SendResponse, getMessaging } from 'firebase-admin/messaging';
import { env } from '@config/env';
import { logger } from '@config/logger';

let initializedApp: App | null = null;
let initAttempted = false;

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

function stripOuterQuotes(val: string): string {
  const trimmed = val.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function normalizePrivateKey(raw: string): string {
  return stripOuterQuotes(raw).replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n');
}

function parseServiceAccount(): ServiceAccount | null {
  const rawJson = stripOuterQuotes(env.FIREBASE_SERVICE_ACCOUNT_JSON ?? '');
  if (rawJson) {
    try {
      const jsonText = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8');
      const parsed = JSON.parse(jsonText);
      if (parsed.private_key && typeof parsed.private_key === 'string') {
        parsed.private_key = normalizePrivateKey(parsed.private_key);
      }
      return parsed as ServiceAccount;
    } catch (err) {
      logger.warn({ err }, 'Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON');
      return null;
    }
  }

  const projectId = stripOuterQuotes(env.FIREBASE_PROJECT_ID ?? '');
  const clientEmail = stripOuterQuotes(env.FIREBASE_CLIENT_EMAIL ?? '');
  const privateKey = normalizePrivateKey(env.FIREBASE_PRIVATE_KEY ?? '');

  if (projectId && clientEmail && privateKey) {
    return {
      projectId,
      clientEmail,
      privateKey,
    };
  }

  return null;
}

function getFirebaseApp(): App | null {
  if (initializedApp) return initializedApp;
  const existingApps = getApps();
  if (existingApps.length > 0) {
    initializedApp = existingApps[0]!;
    return initializedApp;
  }
  if (initAttempted) return null;
  initAttempted = true;

  const serviceAccount = parseServiceAccount();
  if (!serviceAccount) return null;

  try {
    initializedApp = initializeApp({
      credential: cert(serviceAccount),
    });
    logger.info('Firebase Admin SDK initialized for push notifications');
    return initializedApp;
  } catch (err) {
    logger.error({ err }, 'Failed to initialize Firebase Admin SDK');
    return null;
  }
}

export interface MulticastSendInput {
  tokens: string[];
  title: string;
  body: string;
  imageUrl?: string | null;
  data?: Record<string, string>;
}

export interface MulticastSendResult {
  successCount: number;
  failureCount: number;
  invalidTokens: string[];
  failureReasons: string[];
}

export const fcmService = {
  isConfigured(): boolean {
    if (initializedApp || getApps().length > 0) return true;
    return parseServiceAccount() !== null;
  },

  async sendMulticast(input: MulticastSendInput): Promise<MulticastSendResult> {
    const app = getFirebaseApp();
    if (!app) {
      throw new Error('Firebase Admin credentials are not configured');
    }

    const messaging = getMessaging(app);
    const uniqueTokens = Array.from(new Set(input.tokens.filter(Boolean)));
    if (uniqueTokens.length === 0) {
      return { successCount: 0, failureCount: 0, invalidTokens: [], failureReasons: [] };
    }

    let successCount = 0;
    let failureCount = 0;
    const invalidTokens: string[] = [];
    const reasonSet = new Set<string>();

    const chunkSize = 500;
    for (let i = 0; i < uniqueTokens.length; i += chunkSize) {
      const batch = uniqueTokens.slice(i, i + chunkSize);
      const imageUrl = input.imageUrl?.trim() || undefined;

      const message: MulticastMessage = {
        tokens: batch,
        notification: {
          title: input.title,
          body: input.body,
          ...(imageUrl ? { imageUrl } : {}),
        },
        data: input.data ?? {},
        android: {
          priority: 'high',
          notification: {
            channelId: 'viral_ai_prompts_channel',
            sound: 'default',
            ...(imageUrl ? { imageUrl } : {}),
          },
        },
        apns: {
          payload: {
            aps: {
              sound: 'default',
              'mutable-content': 1,
            },
          },
          ...(imageUrl ? { fcmOptions: { imageUrl } } : {}),
        },
      };

      const response = await messaging.sendEachForMulticast(message);
      successCount += response.successCount;
      failureCount += response.failureCount;

      response.responses.forEach((resp: SendResponse, idx: number) => {
        if (!resp.success && resp.error) {
          reasonSet.add(`${resp.error.code || 'unknown'}: ${resp.error.message || 'FCM send error'}`);
          if (INVALID_TOKEN_CODES.has(resp.error.code)) {
            invalidTokens.push(batch[idx]);
          }
        }
      });
    }

    const failureReasons = Array.from(reasonSet).slice(0, 3);
    if (failureCount > 0) {
      logger.warn({ failureCount, successCount, failureReasons }, 'FCM multicast had delivery failures');
    }

    return { successCount, failureCount, invalidTokens, failureReasons };
  },
};

export default fcmService;
