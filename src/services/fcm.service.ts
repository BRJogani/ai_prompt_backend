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

function parseServiceAccount(): ServiceAccount | null {
  const rawJson = env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const jsonText = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8');
      const parsed = JSON.parse(jsonText);
      if (parsed.private_key && typeof parsed.private_key === 'string') {
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
      }
      return parsed as ServiceAccount;
    } catch (err) {
      logger.warn({ err }, 'Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON');
      return null;
    }
  }

  if (env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    return {
      projectId: env.FIREBASE_PROJECT_ID.trim(),
      clientEmail: env.FIREBASE_CLIENT_EMAIL.trim(),
      privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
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
      return { successCount: 0, failureCount: 0, invalidTokens: [] };
    }

    let successCount = 0;
    let failureCount = 0;
    const invalidTokens: string[] = [];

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
        if (!resp.success && resp.error && INVALID_TOKEN_CODES.has(resp.error.code)) {
          invalidTokens.push(batch[idx]);
        }
      });
    }

    return { successCount, failureCount, invalidTokens };
  },
};

export default fcmService;
