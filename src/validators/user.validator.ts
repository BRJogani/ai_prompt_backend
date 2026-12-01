import { z } from 'zod';
import { paginationQuerySchema } from './common.validator';

const optionalBooleanQuery = z.preprocess((val) => {
  if (val === 'true' || val === true) return true;
  if (val === 'false' || val === false) return false;
  return undefined;
}, z.boolean().optional());

export const adminUsersListQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  notificationsEnabled: optionalBooleanQuery,
  isPremium: optionalBooleanQuery,
  isUninstalled: optionalBooleanQuery,
  sortBy: z
    .enum([
      'lastActiveAt',
      'createdAt',
      'promptViewCount',
      'nativeAdCount',
      'interstitialAdCount',
      'rewardedAdCount',
    ])
    .default('lastActiveAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type AdminUsersListQuery = z.infer<typeof adminUsersListQuerySchema>;
