import { Request, Response } from 'express';
import { catchAsync } from '@utils/catchAsync';
import { sendSuccess, buildPaginationMeta } from '@utils/ApiResponse';
import { AdminUsersListQuery } from '@validators/user.validator';
import { userService } from './user.service';

export const userController = {
  adminList: catchAsync(async (req: Request, res: Response) => {
    const query = req.query as unknown as AdminUsersListQuery;
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const result = await userService.listAdmin({ ...query, page, limit });

    return sendSuccess(
      res,
      {
        items: result.items,
        summary: result.summary,
      },
      'App users retrieved',
      200,
      buildPaginationMeta(page, limit, result.total),
    );
  }),
};

export default userController;
