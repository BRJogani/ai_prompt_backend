import { Router } from 'express';
import { authenticate } from '@middleware/authenticate';
import { authorize } from '@middleware/authorize';
import { resolveDeviceUser } from '@middleware/resolveDeviceUser';
import { validate } from '@middleware/validate';
import { uploadMedia } from '@middleware/upload';
import { CONTENT_MANAGE_ROLES, DASHBOARD_READ_ROLES } from '@constants/roles';
import { idParamSchema } from '@validators/common.validator';
import {
  createNotificationCampaignSchema,
  estimateAudienceQuerySchema,
  listCampaignsQuerySchema,
  notificationStatsQuerySchema,
  recordNotificationOpenSchema,
  registerTokenSchema,
  syncNotificationStatusSchema,
  unregisterTokenSchema,
} from '@validators/notification.validator';
import { publicNotificationController, adminNotificationController } from './notification.controller';

export const publicNotificationRouter = Router();
publicNotificationRouter.use(resolveDeviceUser);

publicNotificationRouter.post('/token', validate(registerTokenSchema), publicNotificationController.registerToken);
publicNotificationRouter.delete('/token', validate(unregisterTokenSchema), publicNotificationController.unregisterToken);
publicNotificationRouter.put('/status', validate(syncNotificationStatusSchema), publicNotificationController.syncStatus);
publicNotificationRouter.post('/opened', validate(recordNotificationOpenSchema), publicNotificationController.recordOpen);

export const adminNotificationRouter = Router();
adminNotificationRouter.use(authenticate);

adminNotificationRouter.get(
  '/stats',
  authorize(...DASHBOARD_READ_ROLES),
  validate(notificationStatsQuerySchema, 'query'),
  adminNotificationController.getStats,
);
adminNotificationRouter.get(
  '/estimate',
  authorize(...CONTENT_MANAGE_ROLES),
  validate(estimateAudienceQuerySchema, 'query'),
  adminNotificationController.estimateAudience,
);
adminNotificationRouter.get(
  '/campaigns',
  authorize(...DASHBOARD_READ_ROLES),
  validate(listCampaignsQuerySchema, 'query'),
  adminNotificationController.listCampaigns,
);
adminNotificationRouter.get(
  '/campaigns/:id/stats',
  authorize(...DASHBOARD_READ_ROLES),
  validate(idParamSchema(), 'params'),
  adminNotificationController.getCampaignStats,
);
adminNotificationRouter.post(
  '/upload-image',
  authorize(...CONTENT_MANAGE_ROLES),
  uploadMedia,
  adminNotificationController.uploadImage,
);
adminNotificationRouter.post(
  '/campaigns',
  authorize(...CONTENT_MANAGE_ROLES),
  validate(createNotificationCampaignSchema),
  adminNotificationController.createCampaign,
);
adminNotificationRouter.post(
  '/campaigns/:id/send',
  authorize(...CONTENT_MANAGE_ROLES),
  validate(idParamSchema(), 'params'),
  adminNotificationController.sendCampaign,
);
adminNotificationRouter.delete(
  '/campaigns/:id',
  authorize(...CONTENT_MANAGE_ROLES),
  validate(idParamSchema(), 'params'),
  adminNotificationController.deleteCampaign,
);
