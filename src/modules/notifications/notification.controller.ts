import { Request, Response } from 'express';
import { catchAsync } from '@utils/catchAsync';
import { sendSuccess, buildPaginationMeta } from '@utils/ApiResponse';
import { parseDevicePlatform, headerString } from '@utils/devicePlatform';
import { notificationService } from './notification.service';
import {
  CreateNotificationCampaignInput,
  ListCampaignsQuery,
  NotificationSegmentType,
  NotificationStatsQuery,
  RecordNotificationOpenInput,
  RegisterTokenInput,
  SyncNotificationStatusInput,
  UnregisterTokenInput,
} from '@validators/notification.validator';

export const publicNotificationController = {
  registerToken: catchAsync(async (req: Request, res: Response) => {
    const body = req.body as RegisterTokenInput;
    const platform = body.platform ?? parseDevicePlatform(headerString(req.headers['x-platform']));
    const record = await notificationService.registerToken(req.deviceUser!.id, body.fcmToken, platform);
    return sendSuccess(res, { id: record.id, isActive: record.isActive }, 'Notification token registered', 200);
  }),

  unregisterToken: catchAsync(async (req: Request, res: Response) => {
    const body = req.body as UnregisterTokenInput;
    await notificationService.unregisterToken(req.deviceUser!.id, body?.fcmToken);
    return sendSuccess(res, { unregistered: true }, 'Notification token deactivated');
  }),

  syncStatus: catchAsync(async (req: Request, res: Response) => {
    const body = req.body as SyncNotificationStatusInput;
    const result = await notificationService.syncNotificationStatus(req.deviceUser!.id, body.enabled);
    return sendSuccess(res, result, 'Notification preference updated');
  }),

  recordOpen: catchAsync(async (req: Request, res: Response) => {
    const body = req.body as RecordNotificationOpenInput;
    const result = await notificationService.recordOpen({
      userId: req.deviceUser!.id,
      campaignId: body.campaignId ?? body.notificationId,
      platform: parseDevicePlatform(headerString(req.headers['x-platform'])),
      appVersion: headerString(req.headers['x-app-version']),
    });
    return sendSuccess(res, result, 'Notification open tracked', 201);
  }),
};

export const adminNotificationController = {
  getStats: catchAsync(async (req: Request, res: Response) => {
    const { range, from, to, tzOffset } = req.query as unknown as NotificationStatsQuery;
    const data = await notificationService.getStats(range || '30d', from, to, tzOffset ?? 0);
    return sendSuccess(res, data, 'Notification statistics');
  }),

  estimateAudience: catchAsync(async (req: Request, res: Response) => {
    const { segment } = req.query as unknown as { segment: NotificationSegmentType };
    const data = await notificationService.estimateAudience(segment || 'ALL');
    return sendSuccess(res, data, 'Audience estimate');
  }),

  listCampaigns: catchAsync(async (req: Request, res: Response) => {
    const { status, page, limit } = req.query as unknown as ListCampaignsQuery;
    const { items, total } = await notificationService.listCampaigns({ status, page, limit });
    return sendSuccess(res, items, 'Notification campaigns', 200, buildPaginationMeta(page, limit, total));
  }),

  createCampaign: catchAsync(async (req: Request, res: Response) => {
    const body = req.body as CreateNotificationCampaignInput;
    const campaign = await notificationService.createAndDispatchCampaign(body, req.admin!.id, req.ip);
    const msg = campaign.status === 'SCHEDULED' ? 'Notification campaign scheduled' : 'Notification campaign dispatched';
    return sendSuccess(res, campaign, msg, 201);
  }),

  uploadImage: catchAsync(async (req: Request, res: Response) => {
    const result = await notificationService.uploadImage(req.file!);
    return sendSuccess(res, result, 'Notification image uploaded');
  }),

  sendCampaign: catchAsync(async (req: Request, res: Response) => {
    const campaign = await notificationService.dispatchCampaign(req.params.id, req.admin!.id, req.ip);
    return sendSuccess(res, campaign, 'Notification campaign sent');
  }),

  getCampaignStats: catchAsync(async (req: Request, res: Response) => {
    const tzOffset = Number(req.query.tzOffset ?? 0) || 0;
    const data = await notificationService.getCampaignStats(req.params.id, tzOffset);
    return sendSuccess(res, data, 'Notification campaign statistics');
  }),

  deleteCampaign: catchAsync(async (req: Request, res: Response) => {
    await notificationService.deleteCampaign(req.params.id, req.admin!.id, req.ip);
    return sendSuccess(res, { deleted: true }, 'Notification campaign deleted');
  }),
};
