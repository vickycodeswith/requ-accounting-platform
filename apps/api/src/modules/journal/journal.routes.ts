import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@requ/db';
import { createJournalEntrySchema, paginationSchema } from '@requ/shared';
import { requirePermission } from '../../middleware/auth.js';
import { NotFoundError } from '../../lib/errors.js';
import { postJournalEntry, reverseJournalEntry } from '../ledger/ledger.service.js';

export const journalRouter = Router();

journalRouter.get('/', requirePermission('journal:read'), async (req, res, next) => {
  try {
    const { page, pageSize } = paginationSchema.parse(req.query);
    const { from, to, status, accountId } = z
      .object({
        from: z.coerce.date().optional(),
        to: z.coerce.date().optional(),
        status: z.enum(['DRAFT', 'POSTED', 'REVERSED']).optional(),
        accountId: z.string().uuid().optional(),
      })
      .parse(req.query);

    const where = {
      organizationId: req.auth!.organizationId,
      ...(status ? { status } : {}),
      ...(from || to ? { entryDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      ...(accountId ? { lines: { some: { accountId } } } : {}),
      ...(req.branchId ? { branchId: req.branchId } : {}),
    };

    const [data, total] = await Promise.all([
      prisma.journalEntry.findMany({
        where,
        include: { lines: { include: { account: { select: { code: true, name: true } } } } },
        orderBy: [{ entryDate: 'desc' }, { entryNumber: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.journalEntry.count({ where }),
    ]);

    res.json({ data, meta: { page, pageSize, total } });
  } catch (error) {
    next(error);
  }
});

journalRouter.get('/:id', requirePermission('journal:read'), async (req, res, next) => {
  try {
    const entry = await prisma.journalEntry.findFirst({
      where: { id: req.params.id, organizationId: req.auth!.organizationId },
      include: { lines: { include: { account: true, contact: true, item: true } }, reversedBy: true },
    });
    if (!entry) throw new NotFoundError('Journal entry');
    res.json({ data: entry });
  } catch (error) {
    next(error);
  }
});

journalRouter.post('/', requirePermission('journal:create'), async (req, res, next) => {
  try {
    const input = createJournalEntrySchema.parse(req.body);
    // Only users who may post can create an already-posted entry.
    const post = input.post && req.auth!.role !== 'STAFF';

    const entry = await prisma.$transaction((tx) =>
      postJournalEntry(tx, {
        organizationId: req.auth!.organizationId,
        branchId: input.branchId ?? req.branchId ?? null,
        entryDate: new Date(input.entryDate),
        memo: input.memo,
        currency: input.currency,
        exchangeRate: input.exchangeRate,
        userId: req.auth!.userId,
        lines: input.lines,
        post,
      }),
    );

    res.status(201).json({ data: entry });
  } catch (error) {
    next(error);
  }
});

journalRouter.post('/:id/post', requirePermission('journal:post'), async (req, res, next) => {
  try {
    const draft = await prisma.journalEntry.findFirst({
      where: { id: req.params.id, organizationId: req.auth!.organizationId, status: 'DRAFT' },
      include: { lines: true },
    });
    if (!draft) throw new NotFoundError('Draft journal entry');

    // Re-post through the service so period and balance rules run again, then
    // drop the draft — a draft has no ledger effect, so this is not a mutation
    // of posted history.
    const posted = await prisma.$transaction(async (tx) => {
      const entry = await postJournalEntry(tx, {
        organizationId: draft.organizationId,
        branchId: draft.branchId,
        entryDate: draft.entryDate,
        memo: draft.memo,
        currency: draft.currency,
        exchangeRate: draft.exchangeRate.toString(),
        userId: req.auth!.userId,
        lines: draft.lines.map((l) => ({
          accountId: l.accountId,
          debit: l.debit.toString(),
          credit: l.credit.toString(),
          description: l.description,
          contactId: l.contactId,
          itemId: l.itemId,
          branchId: l.branchId,
          taxCodeId: l.taxCodeId,
        })),
        post: true,
      });
      await tx.journalEntry.delete({ where: { id: draft.id } });
      return entry;
    });

    res.json({ data: posted });
  } catch (error) {
    next(error);
  }
});

journalRouter.post('/:id/reverse', requirePermission('journal:reverse'), async (req, res, next) => {
  try {
    const { reversalDate, memo } = z
      .object({ reversalDate: z.coerce.date().optional(), memo: z.string().max(500).optional() })
      .parse(req.body ?? {});

    const reversal = await reverseJournalEntry({
      organizationId: req.auth!.organizationId,
      journalEntryId: String(req.params.id),
      reversalDate,
      memo,
      userId: req.auth!.userId,
    });

    res.status(201).json({ data: reversal });
  } catch (error) {
    next(error);
  }
});
