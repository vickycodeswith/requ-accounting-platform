import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@requ/db';
import { createInvoiceSchema, paginationSchema } from '@requ/shared';
import { assertBranchAccess, requirePermission } from '../../middleware/auth.js';
import { LedgerError, NotFoundError } from '../../lib/errors.js';
import { reverseJournalEntry } from '../ledger/ledger.service.js';
import { createInvoice, issueInvoice } from './invoices.service.js';

export const invoicesRouter = Router();

invoicesRouter.get('/', requirePermission('invoice:read'), async (req, res, next) => {
  try {
    const { page, pageSize } = paginationSchema.parse(req.query);
    const { status, contactId, from, to, search } = z
      .object({
        status: z.enum(['DRAFT', 'SENT', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'VOID']).optional(),
        contactId: z.string().uuid().optional(),
        from: z.coerce.date().optional(),
        to: z.coerce.date().optional(),
        search: z.string().max(100).optional(),
      })
      .parse(req.query);

    const where = {
      organizationId: req.auth!.organizationId,
      ...(status ? { status } : {}),
      ...(contactId ? { contactId } : {}),
      ...(req.branchId ? { branchId: req.branchId } : {}),
      ...(from || to ? { issueDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      ...(search
        ? {
            OR: [
              { invoiceNumber: { contains: search, mode: 'insensitive' as const } },
              { contact: { displayName: { contains: search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      prisma.invoice.findMany({
        where,
        include: { contact: { select: { id: true, displayName: true } } },
        orderBy: { issueDate: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.invoice.count({ where }),
    ]);

    res.json({ data, meta: { page, pageSize, total } });
  } catch (error) {
    next(error);
  }
});

invoicesRouter.get('/:id', requirePermission('invoice:read'), async (req, res, next) => {
  try {
    const invoice = await prisma.invoice.findFirst({
      where: { id: req.params.id, organizationId: req.auth!.organizationId },
      include: {
        contact: true,
        branch: true,
        lines: { include: { item: true, taxCode: true }, orderBy: { lineNumber: 'asc' } },
        allocations: { include: { payment: true } },
      },
    });
    if (!invoice) throw new NotFoundError('Invoice');
    res.json({ data: invoice });
  } catch (error) {
    next(error);
  }
});

invoicesRouter.post('/', requirePermission('invoice:create'), async (req, res, next) => {
  try {
    const input = createInvoiceSchema.parse(req.body);
    assertBranchAccess(req.auth!, input.branchId);

    const invoice = await createInvoice({
      organizationId: req.auth!.organizationId,
      userId: req.auth!.userId,
      input,
    });
    res.status(201).json({ data: invoice });
  } catch (error) {
    next(error);
  }
});

/** Posts the invoice to the ledger and marks it sent. */
invoicesRouter.post('/:id/issue', requirePermission('invoice:send'), async (req, res, next) => {
  try {
    const invoice = await issueInvoice({
      organizationId: req.auth!.organizationId,
      invoiceId: String(req.params.id),
      userId: req.auth!.userId,
    });
    res.json({ data: invoice });
  } catch (error) {
    next(error);
  }
});

/**
 * Voiding reverses the original journal entry rather than deleting anything;
 * the invoice number stays consumed, which is what BIR expects.
 */
invoicesRouter.post('/:id/void', requirePermission('invoice:void'), async (req, res, next) => {
  try {
    const { reason } = z.object({ reason: z.string().min(3).max(500) }).parse(req.body);

    const invoice = await prisma.invoice.findFirst({
      where: { id: req.params.id, organizationId: req.auth!.organizationId },
    });
    if (!invoice) throw new NotFoundError('Invoice');
    if (invoice.status === 'VOID') throw new LedgerError('Invoice is already void');
    if (Number(invoice.amountPaid) > 0) {
      throw new LedgerError('Refund or unapply the payments before voiding this invoice');
    }

    if (invoice.journalEntryId) {
      await reverseJournalEntry({
        organizationId: req.auth!.organizationId,
        journalEntryId: invoice.journalEntryId,
        memo: `Void invoice ${invoice.invoiceNumber}: ${reason}`,
        userId: req.auth!.userId,
      });
    }

    res.json({
      data: await prisma.invoice.update({
        where: { id: invoice.id },
        data: { status: 'VOID', voidedAt: new Date(), voidReason: reason, balanceDue: '0' },
      }),
    });
  } catch (error) {
    next(error);
  }
});
