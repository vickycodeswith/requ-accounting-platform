
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@requ/db';
import { ROLE_PERMISSIONS } from '@requ/shared';
import { authenticate } from '../../middleware/auth.js';
import { login, logout, refresh, register } from './auth.service.js';

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  organizationId: z.string().uuid().optional(),
});

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  businessName: z.string().trim().min(2).max(150),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
  countryCode: z.enum(['IN', 'PH', 'US', 'GB']),
});

// Public registration: creates a new organization and its OWNER.
authRouter.post('/register', async (req, res, next) => {
  try {
    const input = registerSchema.parse(req.body);

    const result = await register({
      ...input,
      userAgent: req.get('user-agent') ?? undefined,
      ipAddress: req.ip,
    });

    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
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
      .object({
        refreshToken: z.string().min(20),
        organizationId: z.string().uuid().optional(),
      })
      .parse(req.body);

    res.json(await refresh(refreshToken, organizationId));
  } catch (error) {
    next(error);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const { refreshToken } = z
      .object({ refreshToken: z.string() })
      .parse(req.body);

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
        select: {
          id: true,
          name: true,
          slug: true,
          baseCurrency: true,
          isVatRegistered: true,
        },
      }),
      prisma.branch.findMany({
        where: {
          organizationId: auth.organizationId,
          isActive: true,
          ...(auth.allBranches ? {} : { id: { in: auth.branchIds } }),
        },
        select: {
          id: true,
          code: true,
          name: true,
          isHeadOffice: true,
        },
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
