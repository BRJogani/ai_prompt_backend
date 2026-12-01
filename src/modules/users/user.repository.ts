import { prisma } from '@config/database';
import { Prisma } from '@prisma/client';
import { AdminUsersListQuery } from '@validators/user.validator';

export const userRepository = {
  findByUniqueId(uniqueId: string) {
    return prisma.user.findUnique({ where: { uniqueId } });
  },

  create(data: Prisma.UserCreateInput) {
    return prisma.user.create({ data });
  },

  touch(id: string, data: Prisma.UserUpdateInput) {
    return prisma.user.update({ where: { id }, data });
  },

  async listAdmin(query: AdminUsersListQuery) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const conditions: Prisma.UserWhereInput[] = [];
    if (query.search) {
      conditions.push({
        OR: [
          { uniqueId: { contains: query.search, mode: 'insensitive' } },
          { deviceModel: { contains: query.search, mode: 'insensitive' } },
        ],
      });
    }

    if (query.notificationsEnabled === true) {
      conditions.push({
        OR: [
          { notificationsEnabled: true },
          { notificationTokens: { some: { isActive: true } } },
        ],
      });
    } else if (query.notificationsEnabled === false) {
      conditions.push({ notificationsEnabled: false });
      conditions.push({ notificationTokens: { none: { isActive: true } } });
    }

    if (query.isPremium !== undefined) {
      conditions.push({ isPremium: query.isPremium });
    }

    if (query.isUninstalled !== undefined) {
      conditions.push({ isUninstalled: query.isUninstalled });
    }

    const where: Prisma.UserWhereInput = conditions.length > 0 ? { AND: conditions } : {};
    const orderBy: Prisma.UserOrderByWithRelationInput = {
      [query.sortBy ?? 'lastActiveAt']: query.sortOrder ?? 'desc',
    };

    const [
      rows,
      total,
      totalUsers,
      notificationsEnabledUsers,
      removeAdsPurchasedUsers,
      likelyUninstalledUsers,
      sums,
    ] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select: {
          id: true,
          uniqueId: true,
          platform: true,
          appVersion: true,
          deviceModel: true,
          isPremium: true,
          notificationsEnabled: true,
          isUninstalled: true,
          uninstalledAt: true,
          nativeAdCount: true,
          interstitialAdCount: true,
          rewardedAdCount: true,
          promptViewCount: true,
          firstSeenAt: true,
          lastActiveAt: true,
          notificationTokens: {
            where: { isActive: true },
            select: { id: true },
            take: 1,
          },
        },
      }),
      prisma.user.count({ where }),
      prisma.user.count(),
      prisma.user.count({
        where: {
          OR: [
            { notificationsEnabled: true },
            { notificationTokens: { some: { isActive: true } } },
          ],
        },
      }),
      prisma.user.count({ where: { isPremium: true } }),
      prisma.user.count({ where: { isUninstalled: true } }),
      prisma.user.aggregate({
        _sum: {
          promptViewCount: true,
          nativeAdCount: true,
          interstitialAdCount: true,
          rewardedAdCount: true,
        },
      }),
    ]);

    const items = rows.map((u) => ({
      id: u.id,
      uniqueId: u.uniqueId,
      platform: u.platform,
      appVersion: u.appVersion,
      deviceModel: u.deviceModel,
      notificationsEnabled: Boolean(u.notificationsEnabled || u.notificationTokens.length > 0),
      isPremium: u.isPremium,
      isUninstalled: Boolean(u.isUninstalled),
      uninstalledAt: u.uninstalledAt,
      promptViewCount: u.promptViewCount,
      nativeAdCount: u.nativeAdCount,
      interstitialAdCount: u.interstitialAdCount,
      rewardedAdCount: u.rewardedAdCount,
      firstSeenAt: u.firstSeenAt,
      lastActiveAt: u.lastActiveAt,
    }));

    return {
      items,
      total,
      summary: {
        totalUsers,
        notificationsEnabledUsers,
        removeAdsPurchasedUsers,
        likelyUninstalledUsers,
        totalPromptViews: sums._sum.promptViewCount ?? 0,
        totalNativeAds: sums._sum.nativeAdCount ?? 0,
        totalInterstitialAds: sums._sum.interstitialAdCount ?? 0,
        totalRewardedAds: sums._sum.rewardedAdCount ?? 0,
      },
    };
  },
};

export default userRepository;
