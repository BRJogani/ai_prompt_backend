import request from 'supertest';

const users = new Map<string, any>();
const tokens = new Map<string, any>();
const prompts = new Map<string, any>();
const events: any[] = [];

let userSeq = 0;
let tokenSeq = 0;
let eventSeq = 0;

function matchesWhere(user: any, where: any): boolean {
  if (!where) return true;
  if (where.AND) return where.AND.every((cond: any) => matchesWhere(user, cond));
  if (where.OR) return where.OR.some((cond: any) => matchesWhere(user, cond));
  if (where.isPremium !== undefined && user.isPremium !== where.isPremium) return false;
  if (where.isUninstalled !== undefined && Boolean(user.isUninstalled) !== where.isUninstalled) {
    return false;
  }
  if (where.notificationsEnabled !== undefined && user.notificationsEnabled !== where.notificationsEnabled) {
    return false;
  }
  if (where.notificationTokens?.some?.isActive) {
    const hasActive = [...tokens.values()].some((t) => t.userId === user.id && t.isActive);
    if (!hasActive) return false;
  }
  if (where.notificationTokens?.none?.isActive) {
    const hasActive = [...tokens.values()].some((t) => t.userId === user.id && t.isActive);
    if (hasActive) return false;
  }
  if (where.uniqueId?.contains && !user.uniqueId.toLowerCase().includes(where.uniqueId.contains.toLowerCase())) {
    return false;
  }
  if (where.deviceModel?.contains) {
    if (!user.deviceModel || !user.deviceModel.toLowerCase().includes(where.deviceModel.contains.toLowerCase())) {
      return false;
    }
  }
  return true;
}

jest.mock('@config/database', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(({ where }: any) => {
        if (where.uniqueId) return Promise.resolve(users.get(where.uniqueId) ?? null);
        if (where.id) return Promise.resolve([...users.values()].find((u) => u.id === where.id) ?? null);
        return Promise.resolve(null);
      }),
      create: jest.fn(({ data }: any) => {
        const user = {
          id: `user_${++userSeq}`,
          isPremium: false,
          notificationsEnabled: false,
          isUninstalled: false,
          uninstalledAt: null,
          nativeAdCount: 0,
          interstitialAdCount: 0,
          rewardedAdCount: 0,
          promptViewCount: 0,
          firstSeenAt: new Date(),
          lastActiveAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        users.set(user.uniqueId, user);
        return Promise.resolve(user);
      }),
      update: jest.fn(({ where, data }: any) => {
        const user = [...users.values()].find((u) => u.id === where.id);
        if (!user) return Promise.reject(new Error('User not found'));
        for (const [key, val] of Object.entries(data)) {
          if (val && typeof val === 'object' && 'increment' in (val as any)) {
            user[key] = (user[key] ?? 0) + (val as any).increment;
          } else {
            user[key] = val;
          }
        }
        return Promise.resolve(user);
      }),
      updateMany: jest.fn(({ where, data }: any) => {
        let count = 0;
        for (const user of users.values()) {
          if (where?.id?.in && !where.id.in.includes(user.id)) continue;
          Object.assign(user, data);
          count += 1;
        }
        return Promise.resolve({ count });
      }),
      findMany: jest.fn(({ where, skip = 0, take = 20 }: any = {}) => {
        const filtered = [...users.values()].filter((u) => matchesWhere(u, where));
        return Promise.resolve(
          filtered.slice(skip, skip + take).map((u) => ({
            ...u,
            notificationTokens: [...tokens.values()]
              .filter((t) => t.userId === u.id && t.isActive)
              .map((t) => ({ id: t.id })),
          })),
        );
      }),
      count: jest.fn(({ where }: any = {}) => {
        return Promise.resolve([...users.values()].filter((u) => matchesWhere(u, where)).length);
      }),
      aggregate: jest.fn(() => {
        const list = [...users.values()];
        const sum = (field: string) => list.reduce((acc, u) => acc + (u[field] ?? 0), 0);
        return Promise.resolve({
          _sum: {
            promptViewCount: sum('promptViewCount'),
            nativeAdCount: sum('nativeAdCount'),
            interstitialAdCount: sum('interstitialAdCount'),
            rewardedAdCount: sum('rewardedAdCount'),
          },
        });
      }),
    },
    notificationToken: {
      findMany: jest.fn(({ where }: any = {}) => {
        const list = [...tokens.values()].filter((t) => {
          if (where?.fcmToken?.in && !where.fcmToken.in.includes(t.fcmToken)) return false;
          if (where?.userId?.in && !where.userId.in.includes(t.userId)) return false;
          if (where?.isActive !== undefined && t.isActive !== where.isActive) return false;
          return true;
        });
        return Promise.resolve(list);
      }),
      upsert: jest.fn(({ where, create, update }: any) => {
        const existing = tokens.get(where.fcmToken);
        const row = existing
          ? Object.assign(existing, update, { updatedAt: new Date() })
          : { id: `tok_${++tokenSeq}`, createdAt: new Date(), updatedAt: new Date(), ...create };
        tokens.set(row.fcmToken, row);
        return Promise.resolve(row);
      }),
      updateMany: jest.fn(({ where, data }: any) => {
        let count = 0;
        for (const row of tokens.values()) {
          if (where.userId && row.userId !== where.userId) continue;
          if (where.fcmToken?.in && !where.fcmToken.in.includes(row.fcmToken)) continue;
          if (typeof where.fcmToken === 'string' && row.fcmToken !== where.fcmToken) continue;
          Object.assign(row, data);
          count += 1;
        }
        return Promise.resolve({ count });
      }),
    },
    prompt: {
      findUnique: jest.fn(({ where }: any) => Promise.resolve(prompts.get(where.id) ?? null)),
      update: jest.fn(({ where, data }: any) => {
        const prompt = prompts.get(where.id);
        if (!prompt) return Promise.reject(new Error('not found'));
        if (data.viewCount?.increment) prompt.viewCount += data.viewCount.increment;
        return Promise.resolve(prompt);
      }),
    },
    analyticsEvent: {
      create: jest.fn(({ data }: any) => {
        const event = { id: `evt_${++eventSeq}`, createdAt: new Date(), ...data };
        events.push(event);
        return Promise.resolve(event);
      }),
      findFirst: jest.fn(({ where }: any) => {
        const match = events.find(
          (e) =>
            (!where.userId || e.userId === where.userId) &&
            (!where.promptId || e.promptId === where.promptId) &&
            (!where.eventType || e.eventType === where.eventType),
        );
        return Promise.resolve(match ? { id: match.id } : null);
      }),
    },
  },
  connectDatabase: jest.fn().mockResolvedValue(undefined),
  disconnectDatabase: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@repositories/admin.repository', () => ({
  adminRepository: {
    findById: jest.fn(() =>
      Promise.resolve({ id: 'admin_1', email: 'admin@example.com', role: 'SUPER_ADMIN', isActive: true }),
    ),
  },
}));

jest.mock('@utils/jwt', () => ({
  verifyAccessToken: jest.fn(() => ({ sub: 'admin_1', email: 'admin@example.com', role: 'SUPER_ADMIN' })),
  generateAccessToken: jest.fn(() => 'mock-token'),
  generateRefreshToken: jest.fn(() => 'mock-refresh'),
}));

// eslint-disable-next-line import/first
import { createApp } from '../src/app';

const app = createApp();
const deviceA = '550e8400-e29b-41d4-a716-446655440101';
const deviceB = '550e8400-e29b-41d4-a716-446655440102';

beforeAll(() => {
  prompts.set('prompt_1', { id: 'prompt_1', viewCount: 0, copyCount: 0, shareCount: 0 });
});

describe('App Users tracking & Admin /api/v1/admin/users', () => {
  it('blocks unauthenticated access to /api/v1/admin/users', async () => {
    const res = await request(app).get('/api/v1/admin/users');
    expect(res.status).toBe(401);
  });

  it('tracks batch ad impressions, prompt views, and notification status per user', async () => {
    // Device A: register FCM token + batch ad & prompt events + mark premium
    await request(app)
      .post('/api/v1/notifications/token')
      .set('X-Device-ID', deviceA)
      .set('X-Platform', 'android')
      .send({ fcmToken: 'fcm_token_device_a_123456', platform: 'ANDROID' });

    const batchRes = await request(app)
      .post('/api/v1/analytics/batch')
      .set('X-Device-ID', deviceA)
      .send({
        events: [
          { eventType: 'PROMPT_VIEW', promptId: 'prompt_1' },
          { eventType: 'PROMPT_VIEW', promptId: 'prompt_1' },
          { eventType: 'AD_NATIVE_IMPRESSION' },
          { eventType: 'AD_NATIVE_IMPRESSION' },
          { eventType: 'AD_INTERSTITIAL_IMPRESSION' },
          { eventType: 'AD_REWARDED_IMPRESSION' },
        ],
      });
    expect(batchRes.status).toBe(201);
    expect(batchRes.body.data.recorded).toBe(6);

    users.get(deviceA).isPremium = true;

    // Device B: explicitly deny notifications + 1 native ad
    const statusRes = await request(app)
      .put('/api/v1/notifications/status')
      .set('X-Device-ID', deviceB)
      .send({ enabled: false });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.notificationsEnabled).toBe(false);

    await request(app)
      .post('/api/v1/analytics/events')
      .set('X-Device-ID', deviceB)
      .send({ eventType: 'AD_NATIVE_IMPRESSION' });

    const listRes = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', 'Bearer mock-token');

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.summary).toEqual({
      totalUsers: 2,
      notificationsEnabledUsers: 1,
      removeAdsPurchasedUsers: 1,
      likelyUninstalledUsers: 0,
      totalPromptViews: 2,
      totalNativeAds: 3,
      totalInterstitialAds: 1,
      totalRewardedAds: 1,
    });

    const userA = listRes.body.data.items.find((u: any) => u.uniqueId === deviceA);
    expect(userA).toMatchObject({
      notificationsEnabled: true,
      isPremium: true,
      promptViewCount: 2,
      nativeAdCount: 2,
      interstitialAdCount: 1,
      rewardedAdCount: 1,
    });

    const filteredRes = await request(app)
      .get('/api/v1/admin/users?notificationsEnabled=true&isPremium=true')
      .set('Authorization', 'Bearer mock-token');
    expect(filteredRes.status).toBe(200);
    expect(filteredRes.body.data.items).toHaveLength(1);
    expect(filteredRes.body.data.items[0].uniqueId).toBe(deviceA);
  });

  it('marks user likely uninstalled on FCM NotRegistered token deactivation and resets on app activity', async () => {
    const { notificationRepository } = await import('../src/modules/notifications/notification.repository');

    await notificationRepository.deactivateTokensByValue(['fcm_token_device_a_123456']);

    const uninstalledRes = await request(app)
      .get('/api/v1/admin/users?isUninstalled=true')
      .set('Authorization', 'Bearer mock-token');
    expect(uninstalledRes.status).toBe(200);
    expect(uninstalledRes.body.data.items).toHaveLength(1);
    expect(uninstalledRes.body.data.items[0].uniqueId).toBe(deviceA);
    expect(uninstalledRes.body.data.items[0].isUninstalled).toBe(true);
    expect(uninstalledRes.body.data.summary.likelyUninstalledUsers).toBe(1);

    // App opens again -> resets isUninstalled to false
    await request(app)
      .post('/api/v1/analytics/events')
      .set('X-Device-ID', deviceA)
      .send({ eventType: 'APP_OPEN' });

    const activeRes = await request(app)
      .get('/api/v1/admin/users?isUninstalled=true')
      .set('Authorization', 'Bearer mock-token');
    expect(activeRes.status).toBe(200);
    expect(activeRes.body.data.items).toHaveLength(0);
  });
});
