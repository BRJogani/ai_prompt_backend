import request from 'supertest';
import argon2 from 'argon2';

const adminUsers = new Map<string, any>();
const users = new Map<string, any>();
const tokens = new Map<string, any>();
const campaigns = new Map<string, any>();
const analyticsEvents: any[] = [];
let seq = 0;

jest.mock('@services/fcm.service', () => ({
  fcmService: {
    isConfigured: jest.fn(() => true),
    sendMulticast: jest.fn(async ({ tokens: batch }: any) => ({
      successCount: batch.length,
      failureCount: 0,
      invalidTokens: [],
    })),
  },
}));

jest.mock('@config/database', () => ({
  prisma: {
    adminUser: {
      findUnique: jest.fn(({ where }: any) => {
        if (where.email) return Promise.resolve(adminUsers.get(where.email) ?? null);
        if (where.id) return Promise.resolve([...adminUsers.values()].find((a) => a.id === where.id) ?? null);
        return Promise.resolve(null);
      }),
      update: jest.fn(({ where, data }: any) => {
        const admin = [...adminUsers.values()].find((a) => a.id === where.id);
        if (admin) Object.assign(admin, data);
        return Promise.resolve(admin);
      }),
    },
    adminRefreshToken: {
      create: jest.fn(({ data }: any) => Promise.resolve({ id: `rt_${++seq}`, revokedAt: null, createdAt: new Date(), ...data })),
    },
    user: {
      findUnique: jest.fn(({ where }: any) => Promise.resolve(users.get(where.uniqueId) ?? null)),
      create: jest.fn(({ data }: any) => {
        const u = { id: `507f1f77bcf86cd799439${String(++seq).padStart(3, '0')}`, isPremium: false, lastActiveAt: new Date(), createdAt: new Date(), updatedAt: new Date(), ...data };
        users.set(u.uniqueId, u);
        return Promise.resolve(u);
      }),
      update: jest.fn(({ where, data }: any) => {
        const u = [...users.values()].find((x) => x.id === where.id);
        if (u) Object.assign(u, data);
        return Promise.resolve(u);
      }),
    },
    notificationToken: {
      upsert: jest.fn(({ where, create, update }: any) => {
        const existing = tokens.get(where.fcmToken);
        const rec = existing
          ? { ...existing, ...update, updatedAt: new Date() }
          : { id: `tok_${++seq}`, createdAt: new Date(), updatedAt: new Date(), ...create };
        tokens.set(rec.fcmToken, rec);
        return Promise.resolve(rec);
      }),
      updateMany: jest.fn(({ where, data }: any) => {
        let count = 0;
        for (const t of tokens.values()) {
          if (where.userId && t.userId !== where.userId) continue;
          if (where.fcmToken?.in && !where.fcmToken.in.includes(t.fcmToken)) continue;
          if (typeof where.fcmToken === 'string' && t.fcmToken !== where.fcmToken) continue;
          Object.assign(t, data);
          count += 1;
        }
        return Promise.resolve({ count });
      }),
      findMany: jest.fn(({ where }: any = {}) => {
        const res = [...tokens.values()].filter((t) => {
          if (where?.isActive !== undefined && t.isActive !== where.isActive) return false;
          if (where?.platform && t.platform !== where.platform) return false;
          return true;
        });
        return Promise.resolve(res);
      }),
      count: jest.fn(() => Promise.resolve([...tokens.values()].filter((t) => t.isActive).length)),
    },
    notificationCampaign: {
      create: jest.fn(({ data }: any) => {
        const c = {
          id: `507f191e810c19729de86${String(++seq).padStart(3, '0')}`,
          totalTargeted: 0,
          successCount: 0,
          failureCount: 0,
          openCount: 0,
          sentAt: null,
          errorMessage: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        campaigns.set(c.id, c);
        return Promise.resolve(c);
      }),
      findUnique: jest.fn(({ where }: any) => Promise.resolve(campaigns.get(where.id) ?? null)),
      update: jest.fn(({ where, data }: any) => {
        const c = campaigns.get(where.id);
        if (!c) return Promise.resolve(null);
        for (const [k, v] of Object.entries(data)) {
          if (v && typeof v === 'object' && 'increment' in v) {
            c[k] = (c[k] || 0) + (v as any).increment;
          } else {
            c[k] = v;
          }
        }
        c.updatedAt = new Date();
        return Promise.resolve(c);
      }),
      findMany: jest.fn(({ where }: any = {}) => {
        const res = [...campaigns.values()].filter((c) => !where?.status || c.status === where.status);
        return Promise.resolve(res);
      }),
      count: jest.fn(() => Promise.resolve(campaigns.size)),
      delete: jest.fn(({ where }: any) => {
        const c = campaigns.get(where.id);
        campaigns.delete(where.id);
        return Promise.resolve(c);
      }),
    },
    analyticsEvent: {
      create: jest.fn(({ data }: any) => {
        const ev = { id: `ev_${++seq}`, createdAt: new Date(), ...data };
        analyticsEvents.push(ev);
        return Promise.resolve(ev);
      }),
      findMany: jest.fn(({ where }: any = {}) => {
        const res = analyticsEvents.filter((ev) => {
          if (where?.eventType && ev.eventType !== where.eventType) return false;
          if (where?.notificationId?.in && !where.notificationId.in.includes(ev.notificationId)) return false;
          return true;
        });
        return Promise.resolve(res);
      }),
    },
    auditLog: { create: jest.fn(() => Promise.resolve({})) },
  },
  connectDatabase: jest.fn().mockResolvedValue(undefined),
  disconnectDatabase: jest.fn().mockResolvedValue(undefined),
}));

// eslint-disable-next-line import/first
import { createApp } from '../src/app';

const app = createApp();
let adminToken: string;

beforeAll(async () => {
  const passwordHash = await argon2.hash('StrongPass123!');
  adminUsers.set('notif-admin@example.com', {
    id: '507f1f77bcf86cd799439000',
    email: 'notif-admin@example.com',
    name: 'Notif Admin',
    role: 'SUPER_ADMIN',
    passwordHash,
    isActive: true,
    createdAt: new Date(),
  });

  const loginRes = await request(app).post('/api/v1/admin/auth/login').send({
    email: 'notif-admin@example.com',
    password: 'StrongPass123!',
  });
  adminToken = loginRes.body.data.accessToken;
});

beforeEach(() => {
  tokens.clear();
  campaigns.clear();
  analyticsEvents.length = 0;
});

describe('Push Notifications & Retention Statistics', () => {
  it('registers device FCM token, dispatches campaign, records opens, and reports statistics', async () => {
    const tokenRes = await request(app)
      .post('/api/v1/notifications/token')
      .set('X-Device-ID', 'device-notif-001')
      .set('X-Platform', 'android')
      .send({ fcmToken: 'fcm_sample_token_001_abcdefghij', platform: 'ANDROID' });
    expect(tokenRes.status).toBe(200);
    expect(tokenRes.body.data.isActive).toBe(true);

    const estRes = await request(app)
      .get('/api/v1/admin/notifications/estimate?segment=ALL')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(estRes.status).toBe(200);
    expect(estRes.body.data.tokenCount).toBe(1);

    const sendRes = await request(app)
      .post('/api/v1/admin/notifications/campaigns')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Fresh AI Portraits Live',
        body: 'Tap to see today top prompts!',
        segment: 'ALL',
        targetType: 'HOME',
      });
    expect(sendRes.status).toBe(201);
    expect(sendRes.body.data.status).toBe('SENT');
    expect(sendRes.body.data.successCount).toBe(1);

    const campaignId = sendRes.body.data.id;

    const openRes = await request(app)
      .post('/api/v1/notifications/opened')
      .set('X-Device-ID', 'device-notif-001')
      .set('X-Platform', 'android')
      .send({ campaignId });
    expect(openRes.status).toBe(201);
    expect(openRes.body.data.campaignId).toBe(campaignId);

    const statsRes = await request(app)
      .get('/api/v1/admin/notifications/stats?range=30d')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.tokens.totalActive).toBe(1);
    expect(statsRes.body.data.campaigns.totalDelivered).toBe(1);
    expect(statsRes.body.data.opens.totalOpens).toBe(1);
    expect(statsRes.body.data.opens.uniqueOpeners).toBe(1);
    expect(statsRes.body.data.opens.openRate).toBe('100%');

    const campStatsRes = await request(app)
      .get(`/api/v1/admin/notifications/campaigns/${campaignId}/stats`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(campStatsRes.status).toBe(200);
    expect(campStatsRes.body.data.totalOpens).toBe(1);
    expect(campStatsRes.body.data.uniqueOpeners).toBe(1);
    expect(campStatsRes.body.data.openRate).toBe('100%');
    expect(campStatsRes.body.data.platformBreakdown.ANDROID).toBe(1);
  });

  it('schedules a future campaign without sending immediately', async () => {
    const futureIso = new Date(Date.now() + 3600_000).toISOString();
    const res = await request(app)
      .post('/api/v1/admin/notifications/campaigns')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Weekend Pack',
        body: 'Check out weekend prompts',
        segment: 'ALL',
        targetType: 'HOME',
        scheduledAt: futureIso,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('SCHEDULED');
  });
});
