import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '@requ/db';
import { type Permission, type Role, can } from '@requ/shared';
import { env } from '../config/env.js';
import { ForbiddenError, UnauthorizedError } from '../lib/errors.js';

export type AuthContext = {
  userId: string;
  organizationId: string;
  role: Role;
  allBranches: boolean;
  /** Branch ids this user may touch; empty when allBranches is true. */
  branchIds: string[];
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
      /** Active branch from the X-Branch-Id header, validated against access. */
      branchId?: string;
    }
  }
}

export type AccessTokenPayload = {
  sub: string;
  org: string;
  role: Role;
};

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedError();

    const payload = jwt.verify(header.slice(7), env.JWT_ACCESS_SECRET) as AccessTokenPayload;

    // The membership is re-read per request so revoked access takes effect
    // immediately instead of at token expiry.
    const membership = await prisma.membership.findUnique({
      where: { organizationId_userId: { organizationId: payload.org, userId: payload.sub } },
      include: { branchAccess: { select: { branchId: true } }, user: { select: { isActive: true } } },
    });

    if (!membership || !membership.acceptedAt || !membership.user.isActive) {
      throw new UnauthorizedError('Membership is no longer active');
    }

    req.auth = {
      userId: membership.userId,
      organizationId: membership.organizationId,
      role: membership.role,
      allBranches: membership.allBranches,
      branchIds: membership.branchAccess.map((b) => b.branchId),
    };

    const requestedBranch = req.headers['x-branch-id'];
    if (typeof requestedBranch === 'string' && requestedBranch) {
      if (!membership.allBranches && !req.auth.branchIds.includes(requestedBranch)) {
        throw new ForbiddenError('No access to this branch');
      }
      req.branchId = requestedBranch;
    }

    next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      next(new UnauthorizedError('Invalid or expired token'));
      return;
    }
    next(error);
  }
}

export const requirePermission =
  (...permissions: Permission[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(new UnauthorizedError());
    const missing = permissions.filter((p) => !can(req.auth!.role, p));
    if (missing.length > 0) {
      return next(new ForbiddenError(`Missing permission: ${missing.join(', ')}`));
    }
    next();
  };

/** Guards a branch id taken from the request body or query. */
export function assertBranchAccess(auth: AuthContext, branchId: string) {
  if (!auth.allBranches && !auth.branchIds.includes(branchId)) {
    throw new ForbiddenError('No access to this branch');
  }
}
