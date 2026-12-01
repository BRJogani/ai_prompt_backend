import { AnalyticsEventType, DevicePlatform } from '@prisma/client';
import { prisma } from '@config/database';
import { analyticsRepository } from './analytics.repository';
import { promptRepository } from '@modules/prompts/prompt.repository';
import { NotFoundError } from '@utils/ApiError';

interface TrackEventParams {
  eventType: AnalyticsEventType;
  promptId?: string;
  categoryId?: string;
  aiToolId?: string;
  notificationId?: string;
  metadata?: Record<string, unknown>;
  userId: string;
  platform?: DevicePlatform;
  appVersion?: string;
}

type UserCounterField =
  | 'promptViewCount'
  | 'nativeAdCount'
  | 'interstitialAdCount'
  | 'rewardedAdCount';

/**
 * Event types whose corresponding Prompt counter is maintained here.
 * PROMPT_FAVORITE/PROMPT_UNFAVORITE are deliberately excluded: the
 * Favorites module (Phase 5) already updates `favoriteCount` in the same
 * transaction as the Favorite row itself. Incrementing it again from an
 * event the client also fires would double-count every favorite.
 */
const VIEW_EVENTS = new Set<AnalyticsEventType>(['PROMPT_VIEW']);
const COPY_EVENTS = new Set<AnalyticsEventType>(['PROMPT_COPY']);
const SHARE_EVENTS = new Set<AnalyticsEventType>(['PROMPT_SHARE']);

const USER_COUNTER_FIELD_MAP: Partial<Record<AnalyticsEventType, UserCounterField>> = {
  PROMPT_VIEW: 'promptViewCount',
  AD_NATIVE_IMPRESSION: 'nativeAdCount',
  AD_INTERSTITIAL_IMPRESSION: 'interstitialAdCount',
  AD_REWARDED_IMPRESSION: 'rewardedAdCount',
};

async function incrementUserCounters(
  userId: string,
  counts: Partial<Record<UserCounterField, number>>,
) {
  if (typeof prisma.user?.update !== 'function') return;
  const data: Record<string, { increment: number }> = {};
  for (const [field, amount] of Object.entries(counts)) {
    if (amount && amount > 0) {
      data[field] = { increment: amount };
    }
  }
  if (Object.keys(data).length === 0) return;
  await prisma.user.update({ where: { id: userId }, data }).catch(() => undefined);
}

export const analyticsService = {
  async trackEvent(params: TrackEventParams) {
    if (params.promptId) {
      const exists = await promptRepository.existsById(params.promptId);
      if (!exists) throw new NotFoundError('promptId does not reference an existing prompt');
    }

    let isFirstView = false;
    if (params.promptId && VIEW_EVENTS.has(params.eventType)) {
      const alreadyViewed = await analyticsRepository.hasUserViewedPrompt(params.userId, params.promptId);
      isFirstView = !alreadyViewed;
    }

    const event = await analyticsRepository.createEvent({
      userId: params.userId,
      eventType: params.eventType,
      promptId: params.promptId,
      categoryId: params.categoryId,
      aiToolId: params.aiToolId,
      notificationId: params.notificationId,
      metadata: (params.metadata as any) ?? undefined,
      platform: params.platform,
      appVersion: params.appVersion,
    });

    if (params.eventType === 'NOTIFICATION_OPEN' && params.notificationId && typeof prisma.notificationCampaign?.update === 'function') {
      await prisma.notificationCampaign
        .update({ where: { id: params.notificationId }, data: { openCount: { increment: 1 } } })
        .catch(() => undefined);
    }

    const userField = USER_COUNTER_FIELD_MAP[params.eventType];
    if (userField) {
      await incrementUserCounters(params.userId, { [userField]: 1 });
    }

    if (params.promptId) {
      if (VIEW_EVENTS.has(params.eventType) && isFirstView) {
        await promptRepository.incrementViewCount(params.promptId);
      } else if (COPY_EVENTS.has(params.eventType)) {
        await promptRepository.incrementCopyCount(params.promptId);
      } else if (SHARE_EVENTS.has(params.eventType)) {
        await promptRepository.incrementShareCount(params.promptId);
      }
    }

    return event;
  },

  async trackBatchEvents(params: {
    events: Array<Omit<TrackEventParams, 'userId' | 'platform' | 'appVersion'>>;
    userId: string;
    platform?: DevicePlatform;
    appVersion?: string;
  }) {
    const userCounterDeltas: Partial<Record<UserCounterField, number>> = {};
    let recorded = 0;

    for (const item of params.events) {
      if (item.promptId) {
        const exists = await promptRepository.existsById(item.promptId);
        if (!exists) continue;
      }

      let isFirstView = false;
      if (item.promptId && VIEW_EVENTS.has(item.eventType)) {
        const alreadyViewed = await analyticsRepository.hasUserViewedPrompt(params.userId, item.promptId);
        isFirstView = !alreadyViewed;
      }

      await analyticsRepository.createEvent({
        userId: params.userId,
        eventType: item.eventType,
        promptId: item.promptId,
        categoryId: item.categoryId,
        aiToolId: item.aiToolId,
        notificationId: item.notificationId,
        metadata: (item.metadata as any) ?? undefined,
        platform: params.platform,
        appVersion: params.appVersion,
      });
      recorded += 1;

      const userField = USER_COUNTER_FIELD_MAP[item.eventType];
      if (userField) {
        userCounterDeltas[userField] = (userCounterDeltas[userField] ?? 0) + 1;
      }

      if (item.promptId) {
        if (VIEW_EVENTS.has(item.eventType) && isFirstView) {
          await promptRepository.incrementViewCount(item.promptId);
        } else if (COPY_EVENTS.has(item.eventType)) {
          await promptRepository.incrementCopyCount(item.promptId);
        } else if (SHARE_EVENTS.has(item.eventType)) {
          await promptRepository.incrementShareCount(item.promptId);
        }
      }
    }

    await incrementUserCounters(params.userId, userCounterDeltas);
    return { recorded };
  },
};

export default analyticsService;
