import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@requ/db';
import { requirePermission } from '../../middleware/auth.js';
import { ConflictError, NotFoundError } from '../../lib/errors.js';

export const accountsRouter = Router();

const accountSchema = z.object({
  code: z.string().min(1).max(20),
  name: z.string().min(1).max(120),
  type: z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']),
  subtype: z.string(),
  parentId: z.string().uuid().nullish(),
  description: z.string().max(500).nullish(),
  currency: z.string().length(3).nullish(),
});

accountsRouter.get('/', requirePermission('account:read'), async (req, res, next) => {
  try {
    const { type, includeArchived } = z
      .object({
        type: z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']).optional(),
        includeArchived: z.coerce.boolean().default(false),
      })
      .parse(req.query);

    const accounts = await prisma.account.findMany({
      where: {
        organizationId: req.auth!.organizationId,
        ...(type ? { type } : {}),
        ...(includeArchived ? {} : { isActive: true }),
      },
      orderBy: { code: 'asc' },
    });
    res.json({ data: accounts });
  } catch (error) {
    next(error);
  }
});

accountsRouter.post('/', requirePermission('account:manage'), async (req, res, next) => {
  try {
    const input = accountSchema.parse(req.body);
    const account = await prisma.account.create({
      data: { ...input, subtype: input.subtype as never, organizationId: req.auth!.organizationId },
    });
    res.status(201).json({ data: account });
  } catch (error) {
    next(error);
  }
});

accountsRouter.patch('/:id', requirePermission('account:manage'), async (req, res, next) => {
  try {
    const input = accountSchema.partial().parse(req.body);
    const account = await prisma.account.findFirst({
      where: { id: req.params.id, organizationId: req.auth!.organizationId },
    });
    if (!account) throw new NotFoundError('Account');
    // System accounts are wired into the posting rules; only the label may change.
    if (account.systemKey && (input.code || input.type || input.subtype)) {
      throw new ConflictError(`"${account.name}" is a system account — only its name can be edited`);
    }
    res.json({
      data: await prisma.account.update({
        where: { id: account.id },
        data: { ...input, subtype: input.subtype as never },
      }),
    });
  } catch (error) {
    next(error);
  }
});

/** Accounts are archived, never deleted — history must stay readable. */
accountsRouter.delete('/:id', requirePermission('account:manage'), async (req, res, next) => {
  try {
    const account = await prisma.account.findFirst({
      where: { id: req.params.id, organizationId: req.auth!.organizationId },
    });
    if (!account) throw new NotFoundError('Account');
    if (account.systemKey) throw new ConflictError('System accounts cannot be archived');

    const used = await prisma.journalLine.count({ where: { accountId: account.id } });
    await prisma.account.update({ where: { id: account.id }, data: { isActive: false } });
    res.json({ data: { archived: true, hadTransactions: used > 0 } });
  } catch (error) {
    next(error);
  }
});
