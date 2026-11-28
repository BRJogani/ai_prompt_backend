import { prisma } from '@config/database';
import { AnalyticsEventType } from '@prisma/client';
import { DashboardRange } from '@validators/dashboard.validator';
import { attachMultiCategories } from '@modules/prompts/prompt.repository';
import { appSettingService } from '@modules/app-config/app-setting.service';

const MS_PER_MIN = 60_000;

function shiftToClientTz(date: Date, tzOffsetMinutes = 0): Date {
  return new Date(date.getTime() + tzOffsetMinutes * MS_PER_MIN);
}

function fromClientTzDateParts(year: number, monthIdx: number, day: number, endOfDay: boolean, tzOffsetMinutes = 0): Date {
  const utcMs = Date.UTC(year, monthIdx, day, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0);
  return new Date(utcMs - tzOffsetMinutes * MS_PER_MIN);
}

function getClientDayKey(date: Date, tzOffsetMinutes = 0): string {
  return shiftToClientTz(date, tzOffsetMinutes).toISOString().slice(0, 10);
}

function getClientHourKey(date: Date, tzOffsetMinutes = 0): string {
  const h = shiftToClientTz(date, tzOffsetMinutes).getUTCHours();
  return `${h.toString().padStart(2, '0')}:00`;
}

function parseDateOnlyString(raw: string): [number, number, number] | null {
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
}

export function resolveRange(
  range: DashboardRange = 'today',
  from?: string,
  to?: string,
  tzOffsetMinutes = 0,
): { start: Date; end: Date; isAllTime: boolean } {
  const now = new Date();
  const shiftedNow = shiftToClientTz(now, tzOffsetMinutes);
  const y = shiftedNow.getUTCFullYear();
  const m = shiftedNow.getUTCMonth();
  const d = shiftedNow.getUTCDate();

  if ((range === 'custom' || (!range && from && to)) && from && to) {
    const startParts = parseDateOnlyString(from);
    const endParts = parseDateOnlyString(to);
    if (startParts && endParts) {
      return {
        start: fromClientTzDateParts(startParts[0], startParts[1], startParts[2], false, tzOffsetMinutes),
        end: fromClientTzDateParts(endParts[0], endParts[1], endParts[2], true, tzOffsetMinutes),
        isAllTime: false,
      };
    }
    const customStart = new Date(from);
    const customEnd = new Date(to);
    if (!isNaN(customStart.getTime()) && !isNaN(customEnd.getTime())) {
      customStart.setHours(0, 0, 0, 0);
      customEnd.setHours(23, 59, 59, 999);
      return { start: customStart, end: customEnd, isAllTime: false };
    }
  }

  switch (range) {
    case 'today':
      return {
        start: fromClientTzDateParts(y, m, d, false, tzOffsetMinutes),
        end: now,
        isAllTime: false,
      };
    case 'yesterday': {
      const prev = new Date(Date.UTC(y, m, d - 1));
      return {
        start: fromClientTzDateParts(prev.getUTCFullYear(), prev.getUTCMonth(), prev.getUTCDate(), false, tzOffsetMinutes),
        end: fromClientTzDateParts(prev.getUTCFullYear(), prev.getUTCMonth(), prev.getUTCDate(), true, tzOffsetMinutes),
        isAllTime: false,
      };
    }
    case '7d': {
      const prev = new Date(Date.UTC(y, m, d - 6));
      return {
        start: fromClientTzDateParts(prev.getUTCFullYear(), prev.getUTCMonth(), prev.getUTCDate(), false, tzOffsetMinutes),
        end: now,
        isAllTime: false,
      };
    }
    case '30d': {
      const prev = new Date(Date.UTC(y, m, d - 29));
      return {
        start: fromClientTzDateParts(prev.getUTCFullYear(), prev.getUTCMonth(), prev.getUTCDate(), false, tzOffsetMinutes),
        end: now,
        isAllTime: false,
      };
    }
    case 'this_month':
      return {
        start: fromClientTzDateParts(y, m, 1, false, tzOffsetMinutes),
        end: now,
        isAllTime: false,
      };
    case 'last_month': {
      const firstPrev = new Date(Date.UTC(y, m - 1, 1));
      const lastPrev = new Date(Date.UTC(y, m, 0));
      return {
        start: fromClientTzDateParts(firstPrev.getUTCFullYear(), firstPrev.getUTCMonth(), firstPrev.getUTCDate(), false, tzOffsetMinutes),
        end: fromClientTzDateParts(lastPrev.getUTCFullYear(), lastPrev.getUTCMonth(), lastPrev.getUTCDate(), true, tzOffsetMinutes),
        isAllTime: false,
      };
    }
    case 'all_time':
      return { start: new Date(0), end: now, isAllTime: true };
    default:
      return {
        start: fromClientTzDateParts(y, m, d, false, tzOffsetMinutes),
        end: now,
        isAllTime: false,
      };
  }
}

export const dashboardService = {
  async getOverview(range: DashboardRange = 'today', from?: string, to?: string, tzOffset = 0) {
    const notDeletedFilter = { OR: [{ deletedAt: null }, { deletedAt: { isSet: false } }] };
    const { start, end, isAllTime } = resolveRange(range, from, to, tzOffset);
    const eventDateFilter = isAllTime ? {} : { createdAt: { gte: start, lte: end } };

    const shiftedNow = shiftToClientTz(new Date(), tzOffset);
    const ty = shiftedNow.getUTCFullYear();
    const tm = shiftedNow.getUTCMonth();
    const td = shiftedNow.getUTCDate();
    const todayStart = fromClientTzDateParts(ty, tm, td, false, tzOffset);
    const yPrev = new Date(Date.UTC(ty, tm, td - 1));
    const yesterdayStart = fromClientTzDateParts(yPrev.getUTCFullYear(), yPrev.getUTCMonth(), yPrev.getUTCDate(), false, tzOffset);
    const yesterdayEnd = fromClientTzDateParts(yPrev.getUTCFullYear(), yPrev.getUTCMonth(), yPrev.getUTCDate(), true, tzOffset);

    const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000);
    const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000);

    const [
      totalUsers,
      activeToday,
      activeYesterday,
      active7d,
      active30d,
      premiumUsers,
      platformGroups,
      totalPrompts,
      publishedPrompts,
      createdInPeriod,
      totalCategories,
      totalFavorites,
      pendingReports,
      contentTypeCounts,
      eventTypeCounts,
      promptAggregates,
      periodEventsGrouped,
      distinctPeriodUsers,
      distinctPeriodViewers,
      distinctPeriodCopiers,
      pinnedEntries,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { lastActiveAt: { gte: todayStart } } }),
      prisma.user.count({ where: { lastActiveAt: { gte: yesterdayStart, lte: yesterdayEnd } } }),
      prisma.user.count({ where: { lastActiveAt: { gte: sevenDaysAgo } } }),
      prisma.user.count({ where: { lastActiveAt: { gte: thirtyDaysAgo } } }),
      typeof prisma.user?.count === 'function' ? prisma.user.count({ where: { isPremium: true } }).catch(() => 0) : Promise.resolve(0),
      typeof prisma.user?.groupBy === 'function'
        ? prisma.user.groupBy({ by: ['platform'], _count: true }).catch(() => [])
        : Promise.resolve([]),
      prisma.prompt.count({ where: notDeletedFilter }),
      prisma.prompt.count({ where: { AND: [notDeletedFilter, { status: 'PUBLISHED' }] } }),
      isAllTime
        ? prisma.prompt.count({ where: notDeletedFilter })
        : prisma.prompt.count({ where: { AND: [notDeletedFilter, { createdAt: { gte: start, lte: end } }] } }),
      prisma.category.count(),
      prisma.favorite.count(),
      prisma.report.count({ where: { status: 'PENDING' } }),
      prisma.prompt.groupBy({
        by: ['contentType'],
        where: { AND: [notDeletedFilter, { status: 'PUBLISHED' }] },
        _count: true,
      }),
      prisma.analyticsEvent.groupBy({ by: ['eventType'], _count: true }),
      prisma.prompt.aggregate({
        where: { AND: [notDeletedFilter, { status: 'PUBLISHED' }] },
        _sum: { viewCount: true, copyCount: true, shareCount: true, favoriteCount: true },
      }),
      prisma.analyticsEvent.groupBy({
        by: ['eventType'],
        where: eventDateFilter,
        _count: true,
      }),
      // Active users in selected period
      prisma.analyticsEvent.findMany({
        where: { ...eventDateFilter, userId: { not: null } },
        distinct: ['userId'],
        select: { userId: true },
      }),
      // Unique prompt viewers in period
      prisma.analyticsEvent.findMany({
        where: { eventType: 'PROMPT_VIEW', ...eventDateFilter, userId: { not: null } },
        distinct: ['userId'],
        select: { userId: true },
      }),
      // Unique prompt copiers in period
      prisma.analyticsEvent.findMany({
        where: { eventType: 'PROMPT_COPY', ...eventDateFilter, userId: { not: null } },
        distinct: ['userId'],
        select: { userId: true },
      }),
      appSettingService.getTopPinnedEntries().catch(() => []),
    ]);

    const platformBreakdown = { ANDROID: 0, IOS: 0, OTHER: 0 };
    for (const row of platformGroups as Array<{ platform: keyof typeof platformBreakdown; _count: number }>) {
      if (row.platform in platformBreakdown) {
        platformBreakdown[row.platform] = row._count;
      }
    }

    const todayStr = getClientDayKey(new Date(), tzOffset);
    const activePinnedCount = pinnedEntries.filter((e) => e.scheduleStatus === 'ACTIVE').length;
    const scheduledPinnedCount = pinnedEntries.filter((e) => e.scheduleStatus === 'SCHEDULED').length;
    const expiringTodayCount = pinnedEntries.filter((e) => e.endDate === todayStr).length;

    const videoCount = contentTypeCounts.find((c) => c.contentType === 'VIDEO')?._count ?? 0;
    const imageCount = contentTypeCounts.find((c) => c.contentType === 'IMAGE')?._count ?? 0;
    const bothCount = contentTypeCounts.find((c) => c.contentType === 'BOTH')?._count ?? 0;

    // Period specific counts
    const periodEventCounts: Partial<Record<AnalyticsEventType, number>> = {};
    for (const row of periodEventsGrouped) {
      periodEventCounts[row.eventType] = row._count;
    }

    const allTimeEventCounts: Partial<Record<AnalyticsEventType, number>> = {};
    for (const row of eventTypeCounts) {
      allTimeEventCounts[row.eventType] = row._count;
    }

    const periodViews = periodEventCounts['PROMPT_VIEW'] ?? 0;
    const periodCopies = periodEventCounts['PROMPT_COPY'] ?? 0;
    const periodShares = periodEventCounts['PROMPT_SHARE'] ?? 0;
    const periodFavorites = periodEventCounts['PROMPT_FAVORITE'] ?? 0;

    const totalViews = isAllTime ? Math.max(promptAggregates._sum.viewCount ?? 0, periodViews) : periodViews;
    const totalCopies = isAllTime ? Math.max(promptAggregates._sum.copyCount ?? 0, periodCopies) : periodCopies;
    const totalShares = isAllTime ? Math.max(promptAggregates._sum.shareCount ?? 0, periodShares) : periodShares;
    const totalFaves = isAllTime ? Math.max(promptAggregates._sum.favoriteCount ?? totalFavorites, periodFavorites) : periodFavorites;

    // Active users in filter window
    let activeInPeriod = distinctPeriodUsers.length;
    if (range === 'today' && activeInPeriod === 0) {
      activeInPeriod = activeToday;
    } else if (range === 'yesterday' && activeInPeriod === 0) {
      activeInPeriod = activeYesterday;
    } else if (range === '7d' && activeInPeriod === 0) {
      activeInPeriod = active7d;
    } else if ((range === '30d' || range === 'this_month') && activeInPeriod === 0) {
      activeInPeriod = active30d;
    } else if (isAllTime) {
      activeInPeriod = totalUsers;
    }

    // Calculate DAU growth rate vs yesterday
    let dauTrendPercent = 0;
    if (activeYesterday > 0) {
      dauTrendPercent = Math.round(((activeToday - activeYesterday) / activeYesterday) * 100);
    } else if (activeToday > 0) {
      dauTrendPercent = 100;
    }

    const uniqueViewersCount = distinctPeriodViewers.length;
    const uniqueCopiersCount = distinctPeriodCopiers.length;

    // Copy-through conversion rate
    const copyConversionRate =
      uniqueViewersCount > 0
        ? `${Math.min(100, Math.round((uniqueCopiersCount / uniqueViewersCount) * 100))}%`
        : totalViews > 0
        ? `${Math.min(100, Math.round((totalCopies / totalViews) * 100))}%`
        : '0%';

    return {
      users: {
        total: totalUsers,
        activeInPeriod,
        activeToday,
        activeYesterday,
        active7d,
        active30d,
        premiumUsers,
        platformBreakdown,
        dauTrendPercent,
      },
      content: {
        totalPrompts,
        publishedPrompts,
        createdInPeriod,
        draftPrompts: Math.max(0, totalPrompts - publishedPrompts),
        totalCategories,
        totalImages: imageCount + bothCount,
        totalVideos: videoCount + bothCount,
      },
      showcase: {
        activePinnedCount,
        scheduledPinnedCount,
        expiringTodayCount,
      },
      engagement: {
        totalViews,
        totalCopies,
        totalShares,
        totalFavorites: totalFaves,
        uniqueViewers: uniqueViewersCount,
        uniqueCopiers: uniqueCopiersCount,
        copyConversionRate,
      },
      exploration: {
        totalCategoryViews: periodEventCounts['CATEGORY_VIEW'] ?? 0,
        totalPromptViews: periodViews,
        totalPromptCopies: periodCopies,
        totalSearches: periodEventCounts['SEARCH'] ?? 0,
        totalNotificationOpens: periodEventCounts['NOTIFICATION_OPEN'] ?? 0,
      },
      eventCounts: periodEventCounts,
      allTimeEventCounts,
      pendingReports,
      filterInfo: {
        range,
        start: start.toISOString(),
        end: end.toISOString(),
        isAllTime,
      },
    };
  },

  async getTopPrompts(
    metric: 'viewCount' | 'copyCount' | 'favoriteCount' | 'shareCount' | 'trendingScore' = 'viewCount',
    limit = 10,
    range: DashboardRange = 'today',
    from?: string,
    to?: string,
    tzOffset = 0,
  ) {
    const notDeletedFilter = { OR: [{ deletedAt: null }, { deletedAt: { isSet: false } }] };
    const { start, end, isAllTime } = resolveRange(range, from, to, tzOffset);
    const eventDateFilter = isAllTime ? {} : { createdAt: { gte: start, lte: end } };

    // If filtering by a period other than all-time, aggregate events in that period
    const periodPromptScores: Map<string, { views: number; copies: number; favorites: number; shares: number; uniqueViewers: Set<string>; uniqueCopiers: Set<string> }> = new Map();

    if (!isAllTime) {
      const periodEvents = await prisma.analyticsEvent.findMany({
        where: {
          ...eventDateFilter,
          promptId: { not: null },
          eventType: { in: ['PROMPT_VIEW', 'PROMPT_COPY', 'PROMPT_FAVORITE', 'PROMPT_SHARE'] },
        },
        select: {
          promptId: true,
          eventType: true,
          userId: true,
        },
      });

      for (const ev of periodEvents) {
        const pid = ev.promptId;
        if (!pid) continue;
        if (!periodPromptScores.has(pid)) {
          periodPromptScores.set(pid, {
            views: 0,
            copies: 0,
            favorites: 0,
            shares: 0,
            uniqueViewers: new Set(),
            uniqueCopiers: new Set(),
          });
        }
        const score = periodPromptScores.get(pid)!;
        if (ev.eventType === 'PROMPT_VIEW') {
          score.views++;
          if (ev.userId) score.uniqueViewers.add(ev.userId);
        } else if (ev.eventType === 'PROMPT_COPY') {
          score.copies++;
          if (ev.userId) score.uniqueCopiers.add(ev.userId);
        } else if (ev.eventType === 'PROMPT_FAVORITE') {
          score.favorites++;
        } else if (ev.eventType === 'PROMPT_SHARE') {
          score.shares++;
        }
      }
    }

    // Sort prompt IDs based on the requested metric in this period
    let targetPromptIds: string[] = [];
    if (!isAllTime && periodPromptScores.size > 0) {
      const entries = Array.from(periodPromptScores.entries());
      entries.sort(([, a], [, b]) => {
        if (metric === 'copyCount') return b.copies - a.copies || b.views - a.views;
        if (metric === 'favoriteCount') return b.favorites - a.favorites || b.views - a.views;
        if (metric === 'shareCount') return b.shares - a.shares || b.views - a.views;
        if (metric === 'trendingScore') {
          const scoreB = b.views + b.favorites * 3 + b.copies * 2 + b.shares * 5;
          const scoreA = a.views + a.favorites * 3 + a.copies * 2 + a.shares * 5;
          return scoreB - scoreA;
        }
        return b.views - a.views || b.copies - a.copies;
      });
      targetPromptIds = entries.map(([id]) => id).slice(0, limit);
    }

    const promptSelect = {
      id: true,
      title: true,
      slug: true,
      promptText: true,
      categoryId: true,
      categoryIds: true,
      category: { select: { id: true, name: true, slug: true } },
      media: {
        select: { id: true, mediaType: true, secureUrl: true, thumbnailUrl: true },
        orderBy: { sortOrder: 'asc' as const },
        take: 1,
      },
      viewCount: true,
      copyCount: true,
      favoriteCount: true,
      shareCount: true,
      trendingScore: true,
      publishedAt: true,
      createdAt: true,
    };

    let prompts: any[] = [];
    if (targetPromptIds.length > 0) {
      prompts = await prisma.prompt.findMany({
        where: { id: { in: targetPromptIds }, AND: [notDeletedFilter, { status: 'PUBLISHED' }] },
        select: promptSelect,
      });

      const promptMap = new Map(prompts.map((p) => [p.id, p]));
      prompts = targetPromptIds.map((id) => promptMap.get(id)).filter(Boolean);
    }

    // Backfill with all-time top prompts if period has fewer entries
    if (prompts.length < limit) {
      const existingIds = new Set(prompts.map((p) => p.id));
      const backfill = await prisma.prompt.findMany({
        where: {
          AND: [
            notDeletedFilter,
            { status: 'PUBLISHED' },
            existingIds.size > 0 ? { id: { notIn: Array.from(existingIds) } } : {},
          ],
        },
        orderBy: { [metric]: 'desc' },
        take: limit - prompts.length,
        select: promptSelect,
      });
      prompts = [...prompts, ...backfill];
    }

    if (prompts.length === 0) return [];
    const enrichedPrompts = await attachMultiCategories(prompts);

    // Compute unique viewers and copiers for all-time mode if needed
    if (isAllTime) {
      const promptIds = enrichedPrompts.map((p) => p.id);
      const events = await prisma.analyticsEvent.findMany({
        where: {
          promptId: { in: promptIds },
          eventType: { in: ['PROMPT_VIEW', 'PROMPT_COPY'] },
        },
        select: {
          promptId: true,
          eventType: true,
          userId: true,
        },
      });

      const viewersMap = new Map<string, Set<string>>();
      const copiersMap = new Map<string, Set<string>>();

      for (const ev of events) {
        const pid = ev.promptId;
        if (!pid || !ev.userId) continue;
        if (ev.eventType === 'PROMPT_VIEW') {
          if (!viewersMap.has(pid)) viewersMap.set(pid, new Set());
          viewersMap.get(pid)!.add(ev.userId);
        } else if (ev.eventType === 'PROMPT_COPY') {
          if (!copiersMap.has(pid)) copiersMap.set(pid, new Set());
          copiersMap.get(pid)!.add(ev.userId);
        }
      }

      return enrichedPrompts.map((p) => {
        const uniqueViewers = viewersMap.get(p.id)?.size ?? p.viewCount;
        const uniqueCopiers = copiersMap.get(p.id)?.size ?? p.copyCount;
        const copyConversionRate =
          uniqueViewers > 0
            ? `${Math.min(100, Math.round((uniqueCopiers / uniqueViewers) * 100))}%`
            : p.viewCount > 0
            ? `${Math.min(100, Math.round((p.copyCount / p.viewCount) * 100))}%`
            : '0%';

        return {
          ...p,
          periodViews: p.viewCount,
          periodCopies: p.copyCount,
          periodFavorites: p.favoriteCount,
          periodShares: p.shareCount,
          periodScore: Math.round((p.trendingScore ?? 0) * 10) / 10,
          uniqueViewers,
          uniqueCopiers,
          copyConversionRate,
        };
      });
    }

    return enrichedPrompts.map((p) => {
      const periodScore = periodPromptScores.get(p.id);
      const pViews = periodScore?.views ?? 0;
      const pCopies = periodScore?.copies ?? 0;
      const pFavorites = periodScore?.favorites ?? 0;
      const pShares = periodScore?.shares ?? 0;
      const pScore = pViews + pFavorites * 3 + pCopies * 2 + pShares * 5;
      const uniqueViewers = periodScore?.uniqueViewers.size ?? 0;
      const uniqueCopiers = periodScore?.uniqueCopiers.size ?? 0;
      const copyConversionRate =
        uniqueViewers > 0
          ? `${Math.min(100, Math.round((uniqueCopiers / uniqueViewers) * 100))}%`
          : pViews > 0
          ? `${Math.min(100, Math.round((pCopies / pViews) * 100))}%`
          : '0%';

      return {
        ...p,
        periodViews: pViews,
        periodCopies: pCopies,
        periodFavorites: pFavorites,
        periodShares: pShares,
        periodScore: pScore,
        uniqueViewers,
        uniqueCopiers,
        copyConversionRate,
      };
    });
  },

  async getTopCategories(limit = 10, range: DashboardRange = 'today', from?: string, to?: string, tzOffset = 0) {
    const notDeletedFilter = { OR: [{ deletedAt: null }, { deletedAt: { isSet: false } }] };
    const { start, end, isAllTime } = resolveRange(range, from, to, tzOffset);
    const eventDateFilter = isAllTime ? {} : { createdAt: { gte: start, lte: end } };

    const [allCategories, publishedPrompts, categoryViewEvents, periodPromptViewEvents] = await Promise.all([
      prisma.category.findMany({
        select: {
          id: true,
          name: true,
          slug: true,
          description: true,
          iconUrl: true,
          coverImageUrl: true,
          status: true,
          sortOrder: true,
        },
      }),
      prisma.prompt.findMany({
        where: { AND: [notDeletedFilter, { status: 'PUBLISHED' }] },
        select: {
          categoryId: true,
          categoryIds: true,
          viewCount: true,
          copyCount: true,
          favoriteCount: true,
          shareCount: true,
        },
      }),
      prisma.analyticsEvent.findMany({
        where: { eventType: 'CATEGORY_VIEW', categoryId: { not: null }, ...eventDateFilter },
        select: { categoryId: true, userId: true },
      }),
      prisma.analyticsEvent.findMany({
        where: { eventType: { in: ['PROMPT_VIEW', 'PROMPT_COPY'] }, categoryId: { not: null }, ...eventDateFilter },
        select: { categoryId: true, eventType: true },
      }),
    ]);

    const promptStatsByCat = new Map<string, { count: number; views: number; copies: number; favorites: number; shares: number }>();
    for (const p of publishedPrompts) {
      const catIds = Array.from(new Set([p.categoryId, ...(p.categoryIds || [])].filter(Boolean)));
      for (const cid of catIds) {
        const prev = promptStatsByCat.get(cid) ?? { count: 0, views: 0, copies: 0, favorites: 0, shares: 0 };
        prev.count += 1;
        prev.views += p.viewCount ?? 0;
        prev.copies += p.copyCount ?? 0;
        prev.favorites += p.favoriteCount ?? 0;
        prev.shares += p.shareCount ?? 0;
        promptStatsByCat.set(cid, prev);
      }
    }

    const explorationCounts = new Map<string, number>();
    const uniqueExplorers = new Map<string, Set<string>>();
    for (const ev of categoryViewEvents) {
      const cid = ev.categoryId;
      if (!cid) continue;
      explorationCounts.set(cid, (explorationCounts.get(cid) ?? 0) + 1);
      if (ev.userId) {
        if (!uniqueExplorers.has(cid)) uniqueExplorers.set(cid, new Set());
        uniqueExplorers.get(cid)!.add(ev.userId);
      }
    }

    const periodPromptViewsMap = new Map<string, number>();
    const periodPromptCopiesMap = new Map<string, number>();
    for (const ev of periodPromptViewEvents) {
      const cid = ev.categoryId;
      if (!cid) continue;
      if (ev.eventType === 'PROMPT_VIEW') {
        periodPromptViewsMap.set(cid, (periodPromptViewsMap.get(cid) ?? 0) + 1);
      } else if (ev.eventType === 'PROMPT_COPY') {
        periodPromptCopiesMap.set(cid, (periodPromptCopiesMap.get(cid) ?? 0) + 1);
      }
    }

    const result = allCategories.map((c) => {
      const pStats = promptStatsByCat.get(c.id);
      const totalViews = isAllTime ? (pStats?.views ?? 0) : (periodPromptViewsMap.get(c.id) ?? 0);
      const totalCopies = isAllTime ? (pStats?.copies ?? 0) : (periodPromptCopiesMap.get(c.id) ?? pStats?.copies ?? 0);
      const totalFavorites = pStats?.favorites ?? 0;
      const totalShares = pStats?.shares ?? 0;
      const promptCount = pStats?.count ?? 0;
      const explorationCount = explorationCounts.get(c.id) ?? 0;
      const explorers = uniqueExplorers.get(c.id)?.size ?? 0;
      const copyRate = totalViews > 0 ? `${Math.min(100, Math.round((totalCopies / totalViews) * 100))}%` : '0%';

      return {
        category: c,
        promptCount,
        totalViews,
        totalCopies,
        totalFavorites,
        totalShares,
        explorationCount,
        uniqueExplorers: explorers,
        copyRate,
      };
    });

    result.sort((a, b) => {
      if (!isAllTime) {
        return b.explorationCount - a.explorationCount || b.totalViews - a.totalViews || b.promptCount - a.promptCount;
      }
      return b.totalViews - a.totalViews || b.explorationCount - a.explorationCount;
    });

    return result.slice(0, limit);
  },

  async getEngagementAnalytics(range: DashboardRange = 'today', from?: string, to?: string, tzOffset = 0) {
    const { start, end, isAllTime } = resolveRange(range, from, to, tzOffset);
    const [categoriesResult, topPromptsResult] = await Promise.all([
      this.getTopCategories(100, range, from, to, tzOffset),
      this.getTopPrompts('viewCount', 50, range, from, to, tzOffset),
    ]);

    return {
      categoryExplorations: categoriesResult,
      promptEngagement: topPromptsResult,
      filterInfo: {
        range,
        start: start.toISOString(),
        end: end.toISOString(),
        isAllTime,
      },
    };
  },

  async getEventsTimeseries(
    eventType: AnalyticsEventType | undefined,
    range: DashboardRange = 'today',
    from?: string,
    to?: string,
    tzOffset = 0,
  ) {
    const { start, end, isAllTime } = resolveRange(range, from, to, tzOffset);
    const eventDateFilter = isAllTime ? {} : { createdAt: { gte: start, lte: end } };

    const events = await prisma.analyticsEvent.findMany({
      where: {
        ...eventDateFilter,
        ...(eventType ? { eventType } : {}),
      },
      select: { createdAt: true },
    });

    if (range === 'today' || range === 'yesterday') {
      const buckets = new Map<string, number>();
      for (let h = 0; h < 24; h++) {
        buckets.set(`${h.toString().padStart(2, '0')}:00`, 0);
      }
      for (const event of events) {
        const hour = getClientHourKey(event.createdAt, tzOffset);
        buckets.set(hour, (buckets.get(hour) ?? 0) + 1);
      }
      return [...buckets.entries()].map(([date, count]) => ({ date, count }));
    }

    if (range === '7d') {
      const buckets = new Map<string, number>();
      const now = new Date();
      for (let d = 6; d >= 0; d--) {
        const dayDate = new Date(now.getTime() - d * 86_400_000);
        buckets.set(getClientDayKey(dayDate, tzOffset), 0);
      }
      for (const event of events) {
        const day = getClientDayKey(event.createdAt, tzOffset);
        buckets.set(day, (buckets.get(day) ?? 0) + 1);
      }
      return [...buckets.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, count]) => ({ date, count }));
    }

    const buckets = new Map<string, number>();
    for (const event of events) {
      const day = getClientDayKey(event.createdAt, tzOffset);
      buckets.set(day, (buckets.get(day) ?? 0) + 1);
    }

    return [...buckets.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, count]) => ({ date, count }));
  },

  async getDauTimeseries(range: DashboardRange = 'today', from?: string, to?: string, tzOffset = 0) {
    const { start, end, isAllTime } = resolveRange(range, from, to, tzOffset);
    const eventDateFilter = isAllTime ? {} : { createdAt: { gte: start, lte: end } };

    const events = await prisma.analyticsEvent.findMany({
      where: { ...eventDateFilter, userId: { not: null } },
      select: { createdAt: true, userId: true },
    });

    if (range === 'today' || range === 'yesterday') {
      const hourlyUsers = new Map<string, Set<string>>();
      for (let h = 0; h < 24; h++) {
        hourlyUsers.set(`${h.toString().padStart(2, '0')}:00`, new Set());
      }
      for (const ev of events) {
        if (!ev.userId) continue;
        const hour = getClientHourKey(ev.createdAt, tzOffset);
        if (!hourlyUsers.has(hour)) hourlyUsers.set(hour, new Set());
        hourlyUsers.get(hour)!.add(ev.userId);
      }
      return [...hourlyUsers.entries()].map(([date, set]) => ({ date, count: set.size }));
    }

    if (range === '7d') {
      const dailyUsers = new Map<string, Set<string>>();
      const now = new Date();
      for (let d = 6; d >= 0; d--) {
        const dayDate = new Date(now.getTime() - d * 86_400_000);
        dailyUsers.set(getClientDayKey(dayDate, tzOffset), new Set());
      }
      for (const ev of events) {
        if (!ev.userId) continue;
        const day = getClientDayKey(ev.createdAt, tzOffset);
        if (!dailyUsers.has(day)) dailyUsers.set(day, new Set());
        dailyUsers.get(day)!.add(ev.userId);
      }
      return [...dailyUsers.entries()]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([date, set]) => ({ date, count: set.size }));
    }

    const dailyUsers = new Map<string, Set<string>>();
    for (const ev of events) {
      if (!ev.userId) continue;
      const day = getClientDayKey(ev.createdAt, tzOffset);
      if (!dailyUsers.has(day)) dailyUsers.set(day, new Set());
      dailyUsers.get(day)!.add(ev.userId);
    }

    return [...dailyUsers.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([date, usersSet]) => ({ date, count: usersSet.size }));
  },
};

export default dashboardService;
