import { z } from 'zod';

/** Money crosses the wire as a decimal string to avoid float drift. */
export const moneyString = z
  .union([z.string(), z.number()])
  .transform((v) => String(v))
  .refine((v) => /^-?\d+(\.\d{1,6})?$/.test(v), 'must be a decimal amount');

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD');

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  sort: z.string().optional(),
});

export const journalLineSchema = z
  .object({
    accountId: z.string().uuid(),
    debit: moneyString.default('0'),
    credit: moneyString.default('0'),
    description: z.string().max(500).optional(),
    contactId: z.string().uuid().optional(),
    itemId: z.string().uuid().optional(),
    branchId: z.string().uuid().optional(),
    taxCodeId: z.string().uuid().optional(),
  })
  .refine(
    (line) => (Number(line.debit) > 0) !== (Number(line.credit) > 0),
    'each line must be either a debit or a credit, not both or neither',
  );

export const createJournalEntrySchema = z.object({
  entryDate: isoDate,
  branchId: z.string().uuid().optional(),
  memo: z.string().max(1000).optional(),
  currency: z.string().length(3).default('PHP'),
  exchangeRate: moneyString.default('1'),
  lines: z.array(journalLineSchema).min(2),
  post: z.boolean().default(false),
});

export const invoiceLineSchema = z.object({
  itemId: z.string().uuid().optional(),
  description: z.string().min(1).max(500),
  quantity: moneyString.default('1'),
  unitPrice: moneyString,
  discountPercent: moneyString.default('0'),
  taxCodeId: z.string().uuid().optional(),
  accountId: z.string().uuid().optional(),
});

export const createInvoiceSchema = z.object({
  branchId: z.string().uuid(),
  contactId: z.string().uuid(),
  issueDate: isoDate,
  dueDate: isoDate,
  currency: z.string().length(3).default('PHP'),
  exchangeRate: moneyString.default('1'),
  reference: z.string().max(100).optional(),
  notes: z.string().max(2000).optional(),
  terms: z.string().max(2000).optional(),
  lines: z.array(invoiceLineSchema).min(1),
});

export const recordPaymentSchema = z.object({
  contactId: z.string().uuid(),
  direction: z.enum(['RECEIVED', 'PAID']),
  paymentDate: isoDate,
  method: z.enum(['CASH', 'BANK_TRANSFER', 'CHECK', 'CARD', 'GCASH', 'MAYA', 'OTHER']),
  amount: moneyString,
  bankAccountId: z.string().uuid().optional(),
  reference: z.string().max(100).optional(),
  withholdingAmount: moneyString.default('0'),
  allocations: z
    .array(
      z.object({
        invoiceId: z.string().uuid().optional(),
        billId: z.string().uuid().optional(),
        amount: moneyString,
      }),
    )
    .default([]),
});

export type CreateJournalEntryInput = z.infer<typeof createJournalEntrySchema>;
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
