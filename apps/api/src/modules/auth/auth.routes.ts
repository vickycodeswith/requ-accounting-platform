import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@requ/db';
import { ROLE_PERMISSIONS } from '@requ/shared';
import { authenticate } from '../../middleware/auth.js';
import { login, logout, refresh } from './auth.service.js';

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  organizationId: z.string().uuid().optional(),
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const result = await login({
      ...input,
      userAgent: req.get('user-agent') ?? undefined,
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const { refreshToken, organizationId } = z
      .object({ refreshToken: z.string().min(20), organizationId: z.string().uuid().optional() })
      .parse(req.body);
    res.json(await refresh(refreshToken, organizationId));
  } catch (error) {
    next(error);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const { refreshToken } = z.object({ refreshToken: z.string() }).parse(req.body);
    await logout(refreshToken);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

/** Everything the web app needs to render the shell: user, org, branches, permissions. */
authRouter.get('/me', authenticate, async (req, res, next) => {
  try {
    const auth = req.auth!;
    const [user, organization, branches] = await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { id: auth.userId },
        select: { id: true, email: true, fullName: true, avatarUrl: true },
      }),
      prisma.organization.findUniqueOrThrow({
        where: { id: auth.organizationId },
        select: { id: true, name: true, slug: true, baseCurrency: true, isVatRegistered: true },
      }),
      prisma.branch.findMany({
        where: {
          organizationId: auth.organizationId,
          isActive: true,
          ...(auth.allBranches ? {} : { id: { in: auth.branchIds } }),
        },
        select: { id: true, code: true, name: true, isHeadOffice: true },
        orderBy: { code: 'asc' },
      }),
    ]);

    res.json({
      user,
      organization,
      branches,
      role: auth.role,
      permissions: ROLE_PERMISSIONS[auth.role],
    });
  } catch (error) {
    next(error);
  }
});
