import { Request, Response } from 'express';
import { catchAsync } from '@utils/catchAsync';
import { sendSuccess, buildPaginationMeta } from '@utils/ApiResponse';
import { promptService } from './prompt.service';
import { PromptListQuery } from '@validators/prompt.validator';
import { appSettingService } from '@modules/app-config/app-setting.service';

export const promptController = {
  create: catchAsync(async (req: Request, res: Response) => {
    const prompt = await promptService.create(req.body, req.admin!.id, req.ip);
    return sendSuccess(res, prompt, 'Prompt created', 201);
  }),

  update: catchAsync(async (req: Request, res: Response) => {
    const prompt = await promptService.update(req.params.id, req.body, req.admin!.id, req.ip);
    return sendSuccess(res, prompt, 'Prompt updated');
  }),

  duplicate: catchAsync(async (req: Request, res: Response) => {
    const prompt = await promptService.duplicate(req.params.id, req.admin!.id, req.ip);
    return sendSuccess(res, prompt, 'Prompt duplicated', 201);
  }),

  publish: catchAsync(async (req: Request, res: Response) => {
    const prompt = await promptService.publish(req.params.id, req.admin!.id, req.ip);
    return sendSuccess(res, prompt, 'Prompt published');
  }),

  unpublish: catchAsync(async (req: Request, res: Response) => {
    const prompt = await promptService.unpublish(req.params.id, req.admin!.id, req.ip);
    return sendSuccess(res, prompt, 'Prompt unpublished');
  }),

  archive: catchAsync(async (req: Request, res: Response) => {
    const prompt = await promptService.archive(req.params.id, req.admin!.id, req.ip);
    return sendSuccess(res, prompt, 'Prompt archived');
  }),

  remove: catchAsync(async (req: Request, res: Response) => {
    await promptService.remove(req.params.id, req.admin!.id, req.ip);
    return sendSuccess(res, null, 'Prompt deleted');
  }),

  setFlags: catchAsync(async (req: Request, res: Response) => {
    const prompt = await promptService.setFlags(req.params.id, req.body, req.admin!.id, req.ip);
    return sendSuccess(res, prompt, 'Prompt flags updated');
  }),

  attachTags: catchAsync(async (req: Request, res: Response) => {
    const prompt = await promptService.attachTags(req.params.id, req.body.tagSlugs, req.admin!.id, req.ip);
    return sendSuccess(res, prompt, 'Tags attached');
  }),

  detachTag: catchAsync(async (req: Request, res: Response) => {
    const prompt = await promptService.detachTag(req.params.id, req.params.tagId, req.admin!.id, req.ip);
    return sendSuccess(res, prompt, 'Tag detached');
  }),

  getById: catchAsync(async (req: Request, res: Response) => {
    const prompt = await promptService.getById(req.params.id);
    return sendSuccess(res, prompt, 'Prompt');
  }),

  getTopPinned: catchAsync(async (_req: Request, res: Response) => {
    const entries = await appSettingService.getTopPinnedEntries();
    const topPinnedIds = entries.map((e) => e.promptId);
    let items: any[] = [];
    if (topPinnedIds.length) {
      const { prisma } = await import('@config/database');
      const { attachMultiCategories } = await import('./prompt.repository');
      const found = await prisma.prompt.findMany({
        where: { id: { in: topPinnedIds } },
        include: {
          category: { select: { id: true, name: true, slug: true } },
          media: { orderBy: { sortOrder: 'asc' }, take: 1 },
        },
      });
      const enriched = await attachMultiCategories(found);
      const map = new Map(enriched.map((p) => [p.id, p]));
      items = entries
        .map((entry) => {
          const prompt = map.get(entry.promptId);
          if (!prompt) return null;
          return {
            ...prompt,
            pinSchedule: {
              startDate: entry.startDate,
              endDate: entry.endDate,
              startAt: entry.startAt,
              endAt: entry.endAt,
              scheduleStatus: entry.scheduleStatus,
            },
          };
        })
        .filter(Boolean);
    }
    return sendSuccess(res, { items, pinnedIds: topPinnedIds, entries }, 'Top pinned prompts');
  }),

  toggleTopPinned: catchAsync(async (req: Request, res: Response) => {
    const { promptId, startDate, endDate, startAt, endAt } = req.body;
    if (!promptId || typeof promptId !== 'string') {
      return res.status(400).json({ success: false, message: 'promptId is required' });
    }
    const result = await appSettingService.toggleTopPinnedPrompt(
      promptId,
      req.admin!.id,
      req.ip,
      { startDate, endDate, startAt, endAt },
    );
    return sendSuccess(res, result, result.pinned ? 'Prompt pinned to top section' : 'Prompt unpinned from top section');
  }),

  updateTopPinnedSchedule: catchAsync(async (req: Request, res: Response) => {
    const { promptId, startDate, endDate, startAt, endAt } = req.body;
    if (!promptId || typeof promptId !== 'string') {
      return res.status(400).json({ success: false, message: 'promptId is required' });
    }
    const result = await appSettingService.updateTopPinnedSchedule(
      promptId,
      { startDate, endDate, startAt, endAt },
      req.admin!.id,
      req.ip,
    );
    return sendSuccess(res, result, 'Pin schedule updated');
  }),

  reorderTopPinned: catchAsync(async (req: Request, res: Response) => {
    const pinnedIds = req.body.pinnedIds;
    if (!Array.isArray(pinnedIds)) {
      return res.status(400).json({ success: false, message: 'pinnedIds must be an array' });
    }
    const result = await appSettingService.setTopPinnedPromptIds(pinnedIds, req.admin!.id, req.ip);
    return sendSuccess(res, { pinnedIds: result }, 'Top pinned prompts reordered');
  }),

  list: catchAsync(async (req: Request, res: Response) => {
    const query = req.query as unknown as PromptListQuery;
    const { items, total } = await promptService.list(query);
    return sendSuccess(res, items, 'Prompts', 200, buildPaginationMeta(query.page, query.limit, total));
  }),
};

export default promptController;
