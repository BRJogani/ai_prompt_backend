import { logger } from '@config/logger';
import { env } from '@config/env';
import { recalculateTrendingScores } from './recalculateTrending.job';
import { notificationService } from '@modules/notifications/notification.service';

let intervalHandle: NodeJS.Timeout | undefined;
let notifIntervalHandle: NodeJS.Timeout | undefined;

/**
 * Starts periodic background jobs (trending recalculation + scheduled push notifications).
 */
export function startTrendingScheduler(): void {
  const intervalMs = env.TRENDING_RECALC_INTERVAL_MINUTES * 60 * 1000;

  setTimeout(() => {
    recalculateTrendingScores().catch((err) => logger.error({ err }, 'Initial trending recalculation failed'));
    notificationService.processDueScheduledCampaigns().catch((err) => logger.error({ err }, 'Initial scheduled notifications check failed'));
  }, 10_000).unref();

  intervalHandle = setInterval(() => {
    recalculateTrendingScores().catch((err) => logger.error({ err }, 'Scheduled trending recalculation failed'));
  }, intervalMs);
  intervalHandle.unref();

  notifIntervalHandle = setInterval(() => {
    notificationService.processDueScheduledCampaigns().catch((err) => logger.error({ err }, 'Scheduled notifications check failed'));
  }, 60_000);
  notifIntervalHandle.unref();

  logger.info(`🔁 Trending recalculation scheduled every ${env.TRENDING_RECALC_INTERVAL_MINUTES} minute(s) & push scheduler active (1m)`);
}

export function stopTrendingScheduler(): void {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = undefined;
  }
  if (notifIntervalHandle) {
    clearInterval(notifIntervalHandle);
    notifIntervalHandle = undefined;
  }
}
