import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@requ/db';
import { moneyString, paginationSchema } from '@requ/shared';
import { requirePermission } from '../../middleware/auth.js';
import { NotFoundError } from '../../lib/errors.js';

export const itemsRouter = Router();

const itemSchema = z.object({
  sku: z.string().min(1).max(60),
  name: z.string().min(1).max(200),
  description: z.string().max(1000).nullish(),
  type: z.enum(['INVENTORY', 'NON_INVENTORY', 'SERVICE', 'BUNDLE']).default('INVENTORY'),
  unit: z.string().max(20).default('pc'),
  category: z.string().max(80).nullish(),
  barcode: z.string().max(60).nullish(),
  salePrice: moneyString.default('0'),
  purchasePrice: moneyString.default('0'),
  costingMethod: z.enum(['FIFO', 'WEIGHTED_AVERAGE']).default('WEIGHTED_AVERAGE'),
  reorderPoint: moneyString.nullish(),
  reorderQty: moneyString.nullish(),
  taxCodeId: z.string().uuid().nullish(),
  incomeAccountId: z.string().uuid().nullish(),
  expenseAccountId: z.string().uuid().nullish(),
  inventoryAccountId: z.string().uuid().nullish(),
});

itemsRouter.get('/', requirePermission('item:read'), async (req, res, next) => {
  try {
    const { page, pageSize } = paginationSchema.parse(req.query);
    const { search, lowStock } = z
      .object({ search: z.string().max(100).optional(), lowStock: z.coerce.boolean().default(false) })
      .parse(req.query);

    const where = {
      organizationId: req.auth!.organizationId,
      isActive: true,
      ...(search
        ? {
            OR: [
              { sku: { contains: search, mode: 'insensitive' as const } },
              { name: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.item.findMany({
        where,
        include: {
          inventoryLevels: {
            ...(req.branchId ? { where: { branchId: req.branchId } } : {}),
            select: { branchId: true, quantityOnHand: true, quantityOnOrder: true },
          },
        },
        orderBy: { sku: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.item.count({ where }),
    ]);

    const withStock = items.map((item) => {
      const onHand = item.inventoryLevels.reduce((sum, l) => sum + Number(l.quantityOnHand), 0);
      return {
        ...item,
        totalOnHand: onHand,
        needsReorder: item.reorderPoint !== null && onHand <= Number(item.reorderPoint),
      };
    });

    res.json({
      data: lowStock ? withStock.filter((i) => i.needsReorder) : withStock,
      meta: { page, pageSize, total },
    });
  } catch (error) {
    next(error);
  }
});

itemsRouter.post('/', requirePermission('item:manage'), async (req, res, next) => {
  try {
    const input = itemSchema.parse(req.body);
    res.status(201).json({
      data: await prisma.item.create({ data: { ...input, organizationId: req.auth!.organizationId } }),
    });
  } catch (error) {
    next(error);
  }
});

itemsRouter.patch('/:id', requirePermission('item:manage'), async (req, res, next) => {
  try {
    const input = itemSchema.partial().parse(req.body);
    const item = await prisma.item.findFirst({
      where: { id: req.params.id, organizationId: req.auth!.organizationId },
    });
    if (!item) throw new NotFoundError('Item');
    res.json({ data: await prisma.item.update({ where: { id: item.id }, data: input }) });
  } catch (error) {
    next(error);
  }
});
