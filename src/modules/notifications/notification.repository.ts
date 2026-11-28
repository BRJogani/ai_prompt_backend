import { prisma } from '@config/database';
import {
  DevicePlatform,
  NotificationCampaignStatus,
  NotificationSegment,
  NotificationTargetType,
  Prisma,
} from '@prisma/client';

function buildSegmentTokenWhere(segment: NotificationSegment): Prisma.NotificationTokenWhereInput {
  const now = Date.now();
  switch (segment) {
    case 'FREE_USERS':
      return { isActive: true, user: { isPremium: false } };
    case 'PRO_USERS':
      return { isActive: true, user: { isPremium: true } };
    case 'INACTIVE_3D':
      return { isActive: true, user: { lastActiveAt: { lt: new Date(now - 3 * 86_400_000) } } };
    case 'INACTIVE_7D':
      return { isActive: true, user: { lastActiveAt: { lt: new Date(now - 7 * 86_400_000) } } };
    case 'ANDROID':
      return { isActive: true, platform: 'ANDROID' };
    case 'IOS':
      return { isActive: true, platform: 'IOS' };
    case 'ALL':
    default:
      return { isActive: true };
  }
}

export const notificationRepository = {
  upsertToken(userId: string, fcmToken: string, platform: DevicePlatform) {
    return prisma.notificationToken.upsert({
      where: { fcmToken },
      create: { userId, fcmToken, platform, isActive: true },
      update: { userId, platform, isActive: true },
    });
  },

  deactivateUserTokens(userId: string, fcmToken?: string) {
    return prisma.notificationToken.updateMany({
      where: {
        userId,
        ...(fcmToken ? { fcmToken } : {}),
      },
      data: { isActive: false },
    });
  },

  deactivateTokensByValue(tokens: string[]) {
    if (!tokens.length) return Promise.resolve({ count: 0 });
    return prisma.notificationToken.updateMany({
      where: { fcmToken: { in: tokens } },
      data: { isActive: false },
    });
  },

  async getSegmentTargets(segment: NotificationSegment) {
    const where = buildSegmentTokenWhere(segment);
    const rows = await prisma.notificationToken.findMany({
      where,
      select: { id: true, userId: true, fcmToken: true, platform: true },
    });
    const userSet = new Set(rows.map((r) => r.userId));
    return {
      tokens: rows.map((r) => r.fcmToken),
      tokenCount: rows.length,
      userCount: userSet.size,
    };
  },

  createCampaign(data: {
    title: string;
    body: string;
    imageUrl?: string | null;
    targetType: NotificationTargetType;
    targetId?: string | null;
    segment: NotificationSegment;
    status: NotificationCampaignStatus;
    scheduledAt?: Date | null;
    createdByAdminId?: string | null;
  }) {
    return prisma.notificationCampaign.create({ data });
  },

  findCampaignById(id: string) {
    return prisma.notificationCampaign.findUnique({ where: { id } });
  },

  updateCampaign(id: string, data: Prisma.NotificationCampaignUpdateInput) {
    return prisma.notificationCampaign.update({ where: { id }, data });
  },

  deleteCampaign(id: string) {
    return prisma.notificationCampaign.delete({ where: { id } });
  },

  incrementCampaignOpenCount(id: string) {
    return prisma.notificationCampaign.update({
      where: { id },
      data: { openCount: { increment: 1 } },
    });
  },

  findDueScheduledCampaigns(now = new Date()) {
    return prisma.notificationCampaign.findMany({
      where: {
        status: 'SCHEDULED',
        scheduledAt: { lte: now },
      },
      orderBy: { scheduledAt: 'asc' },
    });
  },

  async listCampaigns(params: { status?: NotificationCampaignStatus; page: number; limit: number }) {
    const where: Prisma.NotificationCampaignWhereInput = params.status ? { status: params.status } : {};
    const [items, total] = await Promise.all([
      prisma.notificationCampaign.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.limit,
        take: params.limit,
      }),
      prisma.notificationCampaign.count({ where }),
    ]);
    return { items, total };
  },
};

export default notificationRepository;
