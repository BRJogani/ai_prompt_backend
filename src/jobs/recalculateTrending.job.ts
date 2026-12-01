import { prisma } from '@config/database';
import { logger } from '@config/logger';

/** Lifetime baseline halves every 7 days since publishedAt. */
const HALF_LIFE_DAYS = 7;
const FRESHNESS_WINDOW_HOURS = 48;
const FRESHNESS_BOOST_MAX = 10;
const FRESHNESS_HALF_LIFE_HOURS = 12;
const SCORE_DIFF_THRESHOLD = 0.01;

const ENGAGEMENT_WEIGHTS = {
  view: 1,
  favorite: 3,
  copy: 4,
  share: 5,
} as const;

export interface EngagementCounts {
  viewCount: number;
  favoriteCount: number;
  copyCount: number;
  shareCount: number;
}

export interface ScoreInputs extends EngagementCounts {
  publishedAt: Date | null;
  isTrending?: boolean;
  recent24h?: Partial<EngagementCounts>;
  recent7d?: Partial<EngagementCounts>;
}

function weightedEngagement(counts: Partial<EngagementCounts>): number {
  const views = Math.max(counts.viewCount ?? 0, 0);
  const favorites = Math.max(counts.favoriteCount ?? 0, 0);
  const copies = Math.max(counts.copyCount ?? 0, 0);
  const shares = Math.max(counts.shareCount ?? 0, 0);

  return (
    views * ENGAGEMENT_WEIGHTS.view +
    favorites * ENGAGEMENT_WEIGHTS.favorite +
    copies * ENGAGEMENT_WEIGHTS.copy +
    shares * ENGAGEMENT_WEIGHTS.share
  );
}

/**
 * Computes time-aware trending score:
 * 1. Decayed lifetime engagement (`views*1 + favorites*3 + copies*4 + shares*5`)
 *    halving every 7 days since `publishedAt`.
 * 2. Recent velocity from deduplicated 24h (`x1.5`) and 2-7d (`x0.5`) events so
 *    older prompts with a fresh viral spike can still climb into Trending.
 * 3. Smooth 48h cold-start freshness boost for newly published prompts.
 * 4. Admin `isTrending` boost when explicitly curated.
 */
export function computeTrendingScore(inputs: ScoreInputs): number {
  if (!inputs.publishedAt) return 0;

  const ageMs = Math.max(Date.now() - inputs.publishedAt.getTime(), 0);
  const ageDays = ageMs / (1000 * 60 * 60 * 24);
  const ageHours = ageMs / (1000 * 60 * 60);

  const lifetimeRaw = weightedEngagement(inputs);
  const decayFactor = Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
  const lifetimeScore = lifetimeRaw * decayFactor;

  const recent24hScore = inputs.recent24h ? weightedEngagement(inputs.recent24h) * 1.5 : 0;
  const recent7dTotal = inputs.recent7d ? weightedEngagement(inputs.recent7d) : 0;
  const recent24hRaw = inputs.recent24h ? weightedEngagement(inputs.recent24h) : 0;
  const recent7dPriorScore = Math.max(recent7dTotal - recent24hRaw, 0) * 0.5;

  const freshnessBoost =
    ageHours < FRESHNESS_WINDOW_HOURS
      ? FRESHNESS_BOOST_MAX * Math.pow(0.5, ageHours / FRESHNESS_HALF_LIFE_HOURS)
      : 0;

  let totalScore = lifetimeScore + recent24hScore + recent7dPriorScore + freshnessBoost;

  if (inputs.isTrending) {
    totalScore = totalScore * 1.5 + 50;
  }

  return Math.round(totalScore * 100) / 100;
}

function applyRecentEvent(bucket: EngagementCounts, eventType: string) {
  switch (eventType) {
    case 'PROMPT_VIEW':
      bucket.viewCount += 1;
      break;
    case 'PROMPT_FAVORITE':
      bucket.favoriteCount += 1;
      break;
    case 'PROMPT_COPY':
      bucket.copyCount += 1;
      break;
    case 'PROMPT_SHARE':
      bucket.shareCount += 1;
      break;
  }
}

function emptyCounts(): EngagementCounts {
  return { viewCount: 0, favoriteCount: 0, copyCount: 0, shareCount: 0 };
}

/**
 * Recalculates and persists `trendingScore` for published, non-deleted prompts,
 * skipping writes when the score did not meaningfully change.
 */
export async function recalculateTrendingScores(): Promise<{ updated: number; durationMs: number }> {
  const startedAt = Date.now();
  const now = new Date();
  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [prompts, recentEvents] = await Promise.all([
    prisma.prompt.findMany({
      where: {
        status: 'PUBLISHED',
        OR: [{ deletedAt: null }, { deletedAt: { isSet: false } }],
      },
      select: {
        id: true,
        isTrending: true,
        viewCount: true,
        favoriteCount: true,
        copyCount: true,
        shareCount: true,
        trendingScore: true,
        publishedAt: true,
      },
    }),
    typeof prisma.analyticsEvent?.findMany === 'function'
      ? prisma.analyticsEvent
          .findMany({
            where: {
              createdAt: { gte: sevenDaysAgo },
              eventType: { in: ['PROMPT_VIEW', 'PROMPT_FAVORITE', 'PROMPT_COPY', 'PROMPT_SHARE'] },
              promptId: { not: null },
            },
            select: {
              id: true,
              promptId: true,
              userId: true,
              eventType: true,
              createdAt: true,
            },
          })
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  const recent24hMap = new Map<string, EngagementCounts>();
  const recent7dMap = new Map<string, EngagementCounts>();
  const seenDailyActions = new Set<string>();

  for (const ev of recentEvents) {
    if (!ev.promptId) continue;
    const dayKey = ev.createdAt.toISOString().slice(0, 10);
    // Deduplicate repeat actions per user/prompt/event/day to prevent copy/share spam inflation
    const dedupeKey = `${ev.promptId}:${ev.eventType}:${ev.userId ?? ev.id}:${dayKey}`;
    if (seenDailyActions.has(dedupeKey)) continue;
    seenDailyActions.add(dedupeKey);

    let bucket7d = recent7dMap.get(ev.promptId);
    if (!bucket7d) {
      bucket7d = emptyCounts();
      recent7dMap.set(ev.promptId, bucket7d);
    }
    applyRecentEvent(bucket7d, ev.eventType);

    if (ev.createdAt >= oneDayAgo) {
      let bucket24h = recent24hMap.get(ev.promptId);
      if (!bucket24h) {
        bucket24h = emptyCounts();
        recent24hMap.set(ev.promptId, bucket24h);
      }
      applyRecentEvent(bucket24h, ev.eventType);
    }
  }

  const changedPrompts = prompts
    .map((prompt) => {
      const nextScore = computeTrendingScore({
        viewCount: prompt.viewCount,
        favoriteCount: prompt.favoriteCount,
        copyCount: prompt.copyCount,
        shareCount: prompt.shareCount,
        publishedAt: prompt.publishedAt,
        isTrending: prompt.isTrending,
        recent24h: recent24hMap.get(prompt.id),
        recent7d: recent7dMap.get(prompt.id),
      });
      return { id: prompt.id, prevScore: prompt.trendingScore ?? 0, nextScore };
    })
    .filter((entry) => Math.abs(entry.nextScore - entry.prevScore) >= SCORE_DIFF_THRESHOLD);

  const batchSize = 10;
  for (let i = 0; i < changedPrompts.length; i += batchSize) {
    const chunk = changedPrompts.slice(i, i + batchSize);
    await Promise.all(
      chunk.map((item) =>
        prisma.prompt
          .update({
            where: { id: item.id },
            data: { trendingScore: item.nextScore },
          })
          .catch((err) => {
            logger.warn({ promptId: item.id, err: err.message }, 'Failed to update prompt trending score');
          }),
      ),
    );
  }

  const durationMs = Date.now() - startedAt;
  logger.info(
    { totalPublished: prompts.length, updated: changedPrompts.length, durationMs },
    'Trending scores recalculated',
  );

  return { updated: changedPrompts.length, durationMs };
}

export default recalculateTrendingScores;
