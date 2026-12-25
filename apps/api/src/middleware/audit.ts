import type { NextFunction, Request, Response } from 'express';
import { prisma } from '@requ/db';
import { logger } from '../lib/logger.js';

const MUTATING = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

/**
 * Writes an audit row for every successful mutating request. Detailed
 * field-level diffs are appended by services via `recordAudit` when the
 * before/after state matters (posting, voiding, approving).
 */
export function auditLog(req: Request, res: Response, next: NextFunction) {
  if (!MUTATING.has(req.method)) return next();

  res.on('finish', () => {
    if (res.statusCode >= 400 || !req.auth) return;

    // req.route.path is relative to the mounted router ("/:id/issue"), which
    // is useless on its own — prefix it with the mount point so the audit trail
    // reads "POST /api/v1/invoices/:id/issue".
    const routePath = `${req.baseUrl}${req.route?.path ?? req.path}`.replace(/\/$/, '');
    const action = `${req.method} ${routePath}`;
    prisma.auditLog
      .create({
        data: {
          organizationId: req.auth.organizationId,
          userId: req.auth.userId,
          branchId: req.branchId ?? null,
          action,
          entityType: req.baseUrl.split('/').pop() ?? 'unknown',
          entityId: typeof req.params.id === 'string' ? req.params.id : null,
          ipAddress: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null,
        },
      })
      .catch((error) => logger.warn({ err: error }, 'Failed to write audit log'));
  });

  next();
}
