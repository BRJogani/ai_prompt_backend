import { Router } from 'express';
import { authenticate } from '@middleware/authenticate';
import { authorize } from '@middleware/authorize';
import { validate } from '@middleware/validate';
import { DASHBOARD_READ_ROLES } from '@constants/roles';
import { adminUsersListQuerySchema } from '@validators/user.validator';
import { userController } from './user.controller';

export const adminUserRouter = Router();

adminUserRouter.use(authenticate);
adminUserRouter.get(
  '/',
  authorize(...DASHBOARD_READ_ROLES),
  validate(adminUsersListQuerySchema, 'query'),
  userController.adminList,
);

export default adminUserRouter;
