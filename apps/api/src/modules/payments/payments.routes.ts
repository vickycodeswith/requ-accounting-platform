import { Router } from 'express';
import { prisma } from '@requ/db';
import { paginationSchema, recordPaymentSchema } from '@requ/shared';
import { requirePermission } from '../../middleware/auth.js';
import { NotFoundError } from '../../lib/errors.js';
import { recordPayment } from './payments.service.js';

export const paymentsRouter = Router();

paymentsRouter.get('/', requirePermission('payment:read'), async (req, res, next) => {
  try {
    const { page, pageSize } = paginationSchema.parse(req.query);
    const where = { organizationId: req.auth!.organizationId };

    const [data, total] = await Promise.all([
      prisma.payment.findMany({
        where,
        include: { contact: { select: { displayName: true } }, allocations: true },
        orderBy: { paymentDate: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.payment.count({ where }),
    ]);

    res.json({ data, meta: { page, pageSize, total } });
  } catch (error) {
    next(error);
  }
});

paymentsRouter.get('/:id', requirePermission('payment:read'), async (req, res, next) => {
  try {
    const payment = await prisma.payment.findFirst({
      where: { id: req.params.id, organizationId: req.auth!.organizationId },
      include: { contact: true, allocations: { include: { invoice: true, bill: true } } },
    });
    if (!payment) throw new NotFoundError('Payment');
    res.json({ data: payment });
  } catch (error) {
    next(error);
  }
});

paymentsRouter.post('/', requirePermission('payment:create'), async (req, res, next) => {
  try {
    const input = recordPaymentSchema.parse(req.body);
    const payment = await recordPayment({
      organizationId: req.auth!.organizationId,
      branchId: req.branchId ?? null,
      userId: req.auth!.userId,
      input,
    });
    res.status(201).json({ data: payment });
  } catch (error) {
    next(error);
  }
});
