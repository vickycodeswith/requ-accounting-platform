import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/auth.js';
import {
  balanceSheet,
  profitAndLoss,
  receivablesAging,
  salesBreakdown,
  trialBalance,
} from './reports.service.js';

export const reportsRouter = Router();
reportsRouter.use(requirePermission('report:read'));

const periodSchema = z.object({
  from: z.coerce.date(),
  to: z.coerce.date(),
  // Repeat the param to consolidate a subset: ?branchId=a&branchId=b
  branchId: z.union([z.string().uuid(), z.array(z.string().uuid())]).optional(),
});

const asOfSchema = z.object({
  asOf: z.coerce.date().default(() => new Date()),
  branchId: z.union([z.string().uuid(), z.array(z.string().uuid())]).optional(),
});

const toBranchIds = (value: string | string[] | undefined, fallback?: string) => {
  if (Array.isArray(value)) return value;
  if (value) return [value];
  return fallback ? [fallback] : undefined;
};

reportsRouter.get('/trial-balance', async (req, res, next) => {
  try {
    const { from, to, branchId } = periodSchema.parse(req.query);
    res.json({
      data: await trialBalance({
        organizationId: req.auth!.organizationId,
        from,
        to,
        branchIds: toBranchIds(branchId, req.branchId),
      }),
    });
  } catch (error) {
    next(error);
  }
});

reportsRouter.get('/profit-and-loss', async (req, res, next) => {
  try {
    const { from, to, branchId } = periodSchema.parse(req.query);
    res.json({
      data: await profitAndLoss({
        organizationId: req.auth!.organizationId,
        from,
        to,
        branchIds: toBranchIds(branchId, req.branchId),
      }),
    });
  } catch (error) {
    next(error);
  }
});

reportsRouter.get('/balance-sheet', async (req, res, next) => {
  try {
    const { asOf, branchId } = asOfSchema.parse(req.query);
    res.json({
      data: await balanceSheet({
        organizationId: req.auth!.organizationId,
        asOf,
        branchIds: toBranchIds(branchId, req.branchId),
      }),
    });
  } catch (error) {
    next(error);
  }
});

reportsRouter.get('/aging/receivables', async (req, res, next) => {
  try {
    const { asOf, branchId } = asOfSchema.parse(req.query);
    res.json({
      data: await receivablesAging({
        organizationId: req.auth!.organizationId,
        asOf,
        branchIds: toBranchIds(branchId, req.branchId),
      }),
    });
  } catch (error) {
    next(error);
  }
});

reportsRouter.get('/sales', async (req, res, next) => {
  try {
    const { from, to, branchId } = periodSchema.parse(req.query);
    const { dimension } = z
      .object({ dimension: z.enum(['branch', 'item', 'contact']).default('branch') })
      .parse(req.query);

    res.json({
      data: await salesBreakdown({
        organizationId: req.auth!.organizationId,
        from,
        to,
        branchIds: toBranchIds(branchId, req.branchId),
        dimension,
      }),
    });
  } catch (error) {
    next(error);
  }
});
