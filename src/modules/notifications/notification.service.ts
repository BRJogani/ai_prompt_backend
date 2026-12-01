import { DevicePlatform, NotificationSegment } from '@prisma/client';
import { prisma } from '@config/database';
import { fcmService } from '@services/fcm.service';
import { cloudinaryService } from '@services/cloudinary.service';
import { recordAuditLog } from '@services/audit.service';
import { AUDIT_ACTIONS } from '@constants/adminActions';
import { NotFoundError, ValidationError } from '@utils/ApiError';
import { resolveRange } from '@modules/admin-dashboard/dashboard.service';
import { DashboardRange } from '@validators/dashboard.validator';
import { CreateNotificationCampaignInput } from '@validators/notification.validator';
import { notificationRepository } from './notification.repository';

function shiftToClientTz(date: Date, tzOffsetMinutes = 0): string {
  return new Date(date.getTime() + tzOffsetMinutes * 60_000).toISOString().slice(0, 10);
}

export const notificationService = {
  async registerToken(userId: string, fcmToken: string, platform: DevicePlatform = 'OTHER') {
    const tokenRecord = await notificationRepository.upsertToken(userId, fcmToken, platform);
    if (typeof prisma.user?.update === 'function') {
      await prisma.user
        .update({
          where: { id: userId },
          data: { notificationsEnabled: true, isUninstalled: false, uninstalledAt: null },
        })
        .catch(() => undefined);
    }
    return tokenRecord;
  },

  async unregisterToken(userId: string, fcmToken?: string) {
    const res = await notificationRepository.deactivateUserTokens(userId, fcmToken);
    if (typeof prisma.user?.update === 'function') {
      await prisma.user.update({ where: { id: userId }, data: { notificationsEnabled: false } }).catch(() => undefined);
    }
    return res;
  },

  async syncNotificationStatus(userId: string, enabled: boolean) {
    if (typeof prisma.user?.update === 'function') {
      await prisma.user.update({ where: { id: userId }, data: { notificationsEnabled: enabled } }).catch(() => undefined);
    }
    if (!enabled) {
      await notificationRepository.deactivateUserTokens(userId).catch(() => undefined);
    }
    return { notificationsEnabled: enabled };
  },

  async recordOpen(params: {
    userId: string;
    campaignId?: string;
    platform?: DevicePlatform;
    appVersion?: string;
  }) {
    let validCampaignId: string | undefined;
    if (params.campaignId) {
      const campaign = await notificationRepository.findCampaignById(params.campaignId).catch(() => null);
      if (campaign) {
        validCampaignId = campaign.id;
        await notificationRepository.incrementCampaignOpenCount(campaign.id).catch(() => undefined);
      }
    }

    const event = await prisma.analyticsEvent.create({
      data: {
        userId: params.userId,
        eventType: 'NOTIFICATION_OPEN',
        notificationId: validCampaignId,
        platform: params.platform,
        appVersion: params.appVersion,
        metadata: params.campaignId ? { campaignId: params.campaignId } : undefined,
      },
    });

    return { recorded: true, eventId: event.id, campaignId: validCampaignId ?? null };
  },

  async estimateAudience(segment: NotificationSegment) {
    const { tokenCount, userCount } = await notificationRepository.getSegmentTargets(segment);
    return { segment, tokenCount, userCount };
  },

  async uploadImage(file: Express.Multer.File) {
    if (!file) throw new ValidationError('No image file provided');
    const uploaded = await cloudinaryService.uploadImage(file.buffer, 'notifications');
    return {
      secureUrl: uploaded.secureUrl,
      thumbnailUrl: uploaded.thumbnailUrl,
    };
  },

  async dispatchCampaign(campaignId: string, adminId?: string | null, ipAddress?: string) {
    const campaign = await notificationRepository.findCampaignById(campaignId);
    if (!campaign) throw new NotFoundError('Notification campaign not found');

    const { tokens } = await notificationRepository.getSegmentTargets(campaign.segment);

    if (!fcmService.isConfigured()) {
      await notificationRepository.updateCampaign(campaignId, {
        status: 'FAILED',
        totalTargeted: tokens.length,
        errorMessage: 'Firebase service account credentials are not configured',
      });
      throw new ValidationError(
        'Firebase credentials are not configured yet. Add FIREBASE_SERVICE_ACCOUNT_JSON (or FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY) to backend .env before sending.',
      );
    }

    if (tokens.length === 0) {
      const updated = await notificationRepository.updateCampaign(campaignId, {
        status: 'SENT',
        sentAt: new Date(),
        totalTargeted: 0,
        successCount: 0,
        failureCount: 0,
        errorMessage: 'No active device tokens matched this segment',
      });
      return updated;
    }

    await notificationRepository.updateCampaign(campaignId, {
      status: 'SENDING',
      totalTargeted: tokens.length,
      errorMessage: null,
    });

    try {
      const dataPayload: Record<string, string> = {
        campaignId: campaign.id,
        targetType: campaign.targetType,
        ...(campaign.targetId ? { targetId: campaign.targetId } : {}),
        ...(campaign.imageUrl ? { imageUrl: campaign.imageUrl } : {}),
      };

      const result = await fcmService.sendMulticast({
        tokens,
        title: campaign.title,
        body: campaign.body,
        imageUrl: campaign.imageUrl,
        data: dataPayload,
      });

      if (result.invalidTokens.length > 0) {
        await notificationRepository.deactivateTokensByValue(result.invalidTokens);
      }

      const errorSummary = result.failureReasons?.length ? result.failureReasons.join(' | ').slice(0, 400) : null;

      const updated = await notificationRepository.updateCampaign(campaignId, {
        status: result.successCount === 0 && result.failureCount > 0 ? 'FAILED' : 'SENT',
        sentAt: new Date(),
        totalTargeted: tokens.length,
        successCount: result.successCount,
        failureCount: result.failureCount,
        errorMessage: errorSummary,
      });

      await recordAuditLog({
        adminId: adminId ?? null,
        action: AUDIT_ACTIONS.SEND_NOTIFICATION,
        entityType: 'NotificationCampaign',
        entityId: campaign.id,
        metadata: {
          segment: campaign.segment,
          totalTargeted: tokens.length,
          successCount: result.successCount,
          failureCount: result.failureCount,
          deactivatedTokens: result.invalidTokens.length,
        },
        ipAddress,
      });

      return updated;
    } catch (err: any) {
      await notificationRepository.updateCampaign(campaignId, {
        status: 'FAILED',
        errorMessage: err?.message || 'Push dispatch failed',
      });
      throw err;
    }
  },

  async createAndDispatchCampaign(input: CreateNotificationCampaignInput, adminId: string, ipAddress?: string) {
    const scheduledDate = input.scheduledAt ? new Date(input.scheduledAt) : null;
    if (scheduledDate && Number.isNaN(scheduledDate.getTime())) {
      throw new ValidationError('Invalid scheduledAt timestamp');
    }

    const isScheduledForFuture = scheduledDate !== null && scheduledDate.getTime() > Date.now() + 15_000;

    const campaign = await notificationRepository.createCampaign({
      title: input.title,
      body: input.body,
      imageUrl: input.imageUrl?.trim() || null,
      targetType: input.targetType,
      targetId: input.targetId?.trim() || null,
      segment: input.segment,
      status: isScheduledForFuture ? 'SCHEDULED' : 'DRAFT',
      scheduledAt: isScheduledForFuture ? scheduledDate : null,
      createdByAdminId: adminId,
    });

    if (isScheduledForFuture) {
      await recordAuditLog({
        adminId,
        action: AUDIT_ACTIONS.SCHEDULE_NOTIFICATION,
        entityType: 'NotificationCampaign',
        entityId: campaign.id,
        metadata: { segment: campaign.segment, scheduledAt: scheduledDate!.toISOString() },
        ipAddress,
      });
      return campaign;
    }

    return this.dispatchCampaign(campaign.id, adminId, ipAddress);
  },

  async listCampaigns(params: { status?: any; page: number; limit: number }) {
    const { items, total } = await notificationRepository.listCampaigns(params);
    if (!items.length) return { items: [], total };

    const ids = items.map((c) => c.id);
    const openEvents = await prisma.analyticsEvent.findMany({
      where: {
        eventType: 'NOTIFICATION_OPEN',
        notificationId: { in: ids },
        userId: { not: null },
      },
      select: { notificationId: true, userId: true },
    });

    const openersMap = new Map<string, Set<string>>();
    for (const ev of openEvents) {
      if (!ev.notificationId || !ev.userId) continue;
      if (!openersMap.has(ev.notificationId)) openersMap.set(ev.notificationId, new Set());
      openersMap.get(ev.notificationId)!.add(ev.userId);
    }

    const enriched = items.map((c) => {
      const uniqueOpeners = openersMap.get(c.id)?.size ?? 0;
      const openRate = c.successCount > 0 ? `${Math.min(100, Math.round((c.openCount / c.successCount) * 100))}%` : '0%';
      const deliveryRate = c.totalTargeted > 0 ? `${Math.min(100, Math.round((c.successCount / c.totalTargeted) * 100))}%` : '0%';
      return {
        ...c,
        uniqueOpeners,
        openRate,
        deliveryRate,
      };
    });

    return { items: enriched, total };
  },

  async deleteCampaign(id: string, adminId: string, ipAddress?: string) {
    const existing = await notificationRepository.findCampaignById(id);
    if (!existing) throw new NotFoundError('Notification campaign not found');

    await notificationRepository.deleteCampaign(id);
    await recordAuditLog({
      adminId,
      action: AUDIT_ACTIONS.DELETE_NOTIFICATION,
      entityType: 'NotificationCampaign',
      entityId: id,
      ipAddress,
    });
  },

  async getStats(range: DashboardRange = '30d', from?: string, to?: string, tzOffset = 0) {
    const { start, end, isAllTime } = resolveRange(range, from, to, tzOffset);
    const dateFilter = isAllTime ? {} : { createdAt: { gte: start, lte: end } };

    const [
      activeTokens,
      allCampaigns,
      allTimeOpenEvents,
      periodOpenEvents,
      proTokenCount,
      inactive3dCount,
      inactive7dCount,
    ] = await Promise.all([
      prisma.notificationToken.findMany({
        where: { isActive: true },
        select: { userId: true, platform: true },
      }),
      prisma.notificationCampaign.findMany({
        select: {
          id: true,
          title: true,
          segment: true,
          status: true,
          totalTargeted: true,
          successCount: true,
          failureCount: true,
          openCount: true,
          sentAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.analyticsEvent.findMany({
        where: { eventType: 'NOTIFICATION_OPEN' },
        select: { userId: true, notificationId: true },
      }),
      prisma.analyticsEvent.findMany({
        where: { eventType: 'NOTIFICATION_OPEN', ...dateFilter },
        select: { userId: true, createdAt: true },
      }),
      prisma.notificationToken.count({ where: { isActive: true, user: { isPremium: true } } }).catch(() => 0),
      prisma.notificationToken.count({
        where: { isActive: true, user: { lastActiveAt: { lt: new Date(Date.now() - 3 * 86_400_000) } } },
      }).catch(() => 0),
      prisma.notificationToken.count({
        where: { isActive: true, user: { lastActiveAt: { lt: new Date(Date.now() - 7 * 86_400_000) } } },
      }).catch(() => 0),
    ]);

    const userSet = new Set<string>();
    let android = 0;
    let ios = 0;
    let other = 0;
    for (const t of activeTokens) {
      userSet.add(t.userId);
      if (t.platform === 'ANDROID') android += 1;
      else if (t.platform === 'IOS') ios += 1;
      else other += 1;
    }

    let totalSentCampaigns = 0;
    let totalScheduledCampaigns = 0;
    let totalTargeted = 0;
    let totalDelivered = 0;
    let totalFailed = 0;
    const segmentMap = new Map<string, { sent: number; delivered: number; opens: number }>();

    for (const c of allCampaigns) {
      if (c.status === 'SENT') totalSentCampaigns += 1;
      if (c.status === 'SCHEDULED') totalScheduledCampaigns += 1;
      totalTargeted += c.totalTargeted ?? 0;
      totalDelivered += c.successCount ?? 0;
      totalFailed += c.failureCount ?? 0;

      const seg = segmentMap.get(c.segment) ?? { sent: 0, delivered: 0, opens: 0 };
      if (c.status === 'SENT') seg.sent += 1;
      seg.delivered += c.successCount ?? 0;
      seg.opens += c.openCount ?? 0;
      segmentMap.set(c.segment, seg);
    }

    const allUniqueOpeners = new Set(allTimeOpenEvents.map((e) => e.userId).filter(Boolean));
    const periodUniqueOpeners = new Set(periodOpenEvents.map((e) => e.userId).filter(Boolean));
    const totalOpens = Math.max(
      allTimeOpenEvents.length,
      allCampaigns.reduce((acc, c) => acc + (c.openCount ?? 0), 0),
    );
    const deliveryRate = totalTargeted > 0 ? `${Math.min(100, Math.round((totalDelivered / totalTargeted) * 100))}%` : '0%';
    const openRate = totalDelivered > 0 ? `${Math.min(100, Math.round((totalOpens / totalDelivered) * 100))}%` : '0%';

    const dailyBuckets = new Map<string, { opens: number; users: Set<string> }>();
    for (const ev of periodOpenEvents) {
      const day = shiftToClientTz(ev.createdAt, tzOffset);
      const bucket = dailyBuckets.get(day) ?? { opens: 0, users: new Set() };
      bucket.opens += 1;
      if (ev.userId) bucket.users.add(ev.userId);
      dailyBuckets.set(day, bucket);
    }
    const opensTimeseries = [...dailyBuckets.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([date, b]) => ({ date, opens: b.opens, uniqueUsers: b.users.size }));

    const segmentBreakdown = [...segmentMap.entries()].map(([segment, s]) => ({
      segment,
      campaigns: s.sent,
      delivered: s.delivered,
      opens: s.opens,
      openRate: s.delivered > 0 ? `${Math.min(100, Math.round((s.opens / s.delivered) * 100))}%` : '0%',
    }));

    return {
      fcmConfigured: fcmService.isConfigured(),
      tokens: {
        totalActive: activeTokens.length,
        reachableUsers: userSet.size,
        android,
        ios,
        other,
        proTokens: proTokenCount,
        inactive3dTokens: inactive3dCount,
        inactive7dTokens: inactive7dCount,
      },
      campaigns: {
        totalSent: totalSentCampaigns,
        totalScheduled: totalScheduledCampaigns,
        totalTargeted,
        totalDelivered,
        totalFailed,
        deliveryRate,
      },
      opens: {
        totalOpens,
        uniqueOpeners: allUniqueOpeners.size,
        openRate,
        opensInPeriod: periodOpenEvents.length,
        uniqueOpenersInPeriod: periodUniqueOpeners.size,
      },
      opensTimeseries,
      segmentBreakdown,
    };
  },

  async getCampaignStats(campaignId: string, tzOffset = 0) {
    const campaign = await notificationRepository.findCampaignById(campaignId);
    if (!campaign) throw new NotFoundError('Notification campaign not found');

    const openEvents = await prisma.analyticsEvent.findMany({
      where: {
        eventType: 'NOTIFICATION_OPEN',
        notificationId: campaign.id,
      },
      select: {
        userId: true,
        platform: true,
        createdAt: true,
      },
    });

    const uniqueUsers = new Set<string>();
    const platformBreakdown = { ANDROID: 0, IOS: 0, OTHER: 0 };
    const dailyMap = new Map<string, { opens: number; users: Set<string> }>();

    for (const ev of openEvents) {
      if (ev.userId) uniqueUsers.add(ev.userId);
      if (ev.platform === 'ANDROID') platformBreakdown.ANDROID += 1;
      else if (ev.platform === 'IOS') platformBreakdown.IOS += 1;
      else platformBreakdown.OTHER += 1;

      const day = shiftToClientTz(ev.createdAt, tzOffset);
      const bucket = dailyMap.get(day) ?? { opens: 0, users: new Set() };
      bucket.opens += 1;
      if (ev.userId) bucket.users.add(ev.userId);
      dailyMap.set(day, bucket);
    }

    const totalOpens = Math.max(campaign.openCount ?? 0, openEvents.length);
    const deliveryRate =
      campaign.totalTargeted > 0
        ? `${Math.min(100, Math.round((campaign.successCount / campaign.totalTargeted) * 100))}%`
        : '0%';
    const openRate =
      campaign.successCount > 0
        ? `${Math.min(100, Math.round((totalOpens / campaign.successCount) * 100))}%`
        : '0%';

    const opensTimeline = [...dailyMap.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([date, b]) => ({ date, opens: b.opens, uniqueUsers: b.users.size }));

    return {
      campaign,
      deliveryRate,
      openRate,
      totalOpens,
      uniqueOpeners: uniqueUsers.size,
      platformBreakdown,
      opensTimeline,
    };
  },

  async processDueScheduledCampaigns(): Promise<{ processed: number; sent: number; failed: number }> {
    const due = await notificationRepository.findDueScheduledCampaigns();
    let sent = 0;
    let failed = 0;
    for (const campaign of due) {
      try {
        await this.dispatchCampaign(campaign.id);
        sent += 1;
      } catch {
        failed += 1;
      }
    }
    return { processed: due.length, sent, failed };
  },
};

export default notificationService;
