import { z } from 'zod';
import { idSchema, paginationQuerySchema } from './common.validator';
import { dashboardRangeEnum } from './dashboard.validator';

export const notificationSegmentEnum = z.enum([
  'ALL',
  'FREE_USERS',
  'PRO_USERS',
  'INACTIVE_3D',
  'INACTIVE_7D',
  'ANDROID',
  'IOS',
]);
export type NotificationSegmentType = z.infer<typeof notificationSegmentEnum>;

export const notificationTargetTypeEnum = z.enum(['HOME', 'PROMPT', 'CATEGORY', 'PRO']);
export type NotificationTargetTypeValue = z.infer<typeof notificationTargetTypeEnum>;

export const notificationCampaignStatusEnum = z.enum(['DRAFT', 'SCHEDULED', 'SENDING', 'SENT', 'FAILED']);

export const registerTokenSchema = z.object({
  fcmToken: z.string().trim().min(10, 'fcmToken is required').max(4096),
  platform: z.enum(['ANDROID', 'IOS', 'OTHER']).optional(),
});
export type RegisterTokenInput = z.infer<typeof registerTokenSchema>;

export const unregisterTokenSchema = z.object({
  fcmToken: z.string().trim().min(1).max(4096).optional(),
});
export type UnregisterTokenInput = z.infer<typeof unregisterTokenSchema>;

export const syncNotificationStatusSchema = z.object({
  enabled: z.boolean(),
});
export type SyncNotificationStatusInput = z.infer<typeof syncNotificationStatusSchema>;

export const recordNotificationOpenSchema = z.object({
  campaignId: idSchema.optional(),
  notificationId: idSchema.optional(),
});
export type RecordNotificationOpenInput = z.infer<typeof recordNotificationOpenSchema>;

export const createNotificationCampaignSchema = z
  .object({
    title: z.string().trim().min(1, 'Notification title is required').max(120),
    body: z.string().trim().min(1, 'Notification message body is required').max(500),
    imageUrl: z
      .string()
      .trim()
      .url('imageUrl must be a valid URL')
      .optional()
      .or(z.literal('')),
    targetType: notificationTargetTypeEnum.default('HOME'),
    targetId: idSchema.optional().or(z.literal('')),
    segment: notificationSegmentEnum.default('ALL'),
    scheduledAt: z.string().datetime().optional().or(z.literal('')),
  })
  .refine(
    (data) => {
      if ((data.targetType === 'PROMPT' || data.targetType === 'CATEGORY') && !data.targetId) {
        return false;
      }
      return true;
    },
    { message: 'targetId is required when targetType is PROMPT or CATEGORY', path: ['targetId'] },
  );
export type CreateNotificationCampaignInput = z.infer<typeof createNotificationCampaignSchema>;

export const listCampaignsQuerySchema = paginationQuerySchema.extend({
  status: notificationCampaignStatusEnum.optional(),
});
export type ListCampaignsQuery = z.infer<typeof listCampaignsQuerySchema>;

export const estimateAudienceQuerySchema = z.object({
  segment: notificationSegmentEnum.default('ALL'),
});

export const notificationStatsQuerySchema = z.object({
  range: dashboardRangeEnum.default('30d').optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  tzOffset: z.coerce.number().int().min(-720).max(840).default(0).optional(),
});
export type NotificationStatsQuery = z.infer<typeof notificationStatsQuerySchema>;
