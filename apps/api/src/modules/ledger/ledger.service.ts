import Decimal from 'decimal.js';
import {
  type JournalSource,
  type Prisma,
  prisma,
  type AccountType,
} from '@requ/db';
import { money, roundMoney } from '@requ/shared';
import { ForbiddenError, LedgerError, NotFoundError } from '../../lib/errors.js';
import { drawDocumentNumber } from './numbering.service.js';

export type PostLineInput = {
  accountId: string;
  debit?: Decimal | string | number;
  credit?: Decimal | string | number;
  description?: string | null;
  contactId?: string | null;
  itemId?: string | null;
  branchId?: string | null;
  taxCodeId?: string | null;
};

export type PostEntryInput = {
  organizationId: string;
  branchId?: string | null;
  entryDate: Date;
  lines: PostLineInput[];
  source?: JournalSource;
  sourceType?: string | null;
  sourceId?: string | null;
  memo?: string | null;
  currency?: string;
  exchangeRate?: Decimal | string | number;
  userId?: string | null;
  /** DRAFT entries are saved but do not affect balances until posted. */
  post?: boolean;
};

/** Debit increases assets and expenses; credit increases the rest. */
const DEBIT_POSITIVE: AccountType[] = ['ASSET', 'EXPENSE'];

export const normalBalanceSign = (type: AccountType): 1 | -1 =>
  DEBIT_POSITIVE.includes(type) ? 1 : -1;

/**
 * Refuses to post into a period that has been closed. SOFT_CLOSED periods stay
 * open to accountants and owners so late adjustments are still possible.
 */
export async function assertPeriodOpen(
  tx: Prisma.TransactionClient,
  organizationId: string,
  entryDate: Date,
  role: string,
) {
  const period = await tx.fiscalPeriod.findFirst({
    where: {
      organizationId,
      startDate: { lte: entryDate },
      endDate: { gte: entryDate },
    },
  });

  // No period row means the org has not defined that year yet — allowed.
  if (!period || period.status === 'OPEN') return;

  if (period.status === 'CLOSED') {
    throw new LedgerError(
      `Period ${period.name} is closed. Post the correction to an open period instead.`,
    );
  }
  if (period.status === 'SOFT_CLOSED' && !['OWNER', 'ACCOUNTANT'].includes(role)) {
    throw new ForbiddenError(`Period ${period.name} is closed to your role.`);
  }
}

function validateBalanced(lines: PostLineInput[], currency: string) {
  if (lines.length < 2) {
    throw new LedgerError('A journal entry needs at least two lines');
  }

  let debits = money(0);
  let credits = money(0);

  for (const [index, line] of lines.entries()) {
    const debit = roundMoney(line.debit ?? 0, currency);
    const credit = roundMoney(line.credit ?? 0, currency);

    if (debit.isNegative() || credit.isNegative()) {
      throw new LedgerError(`Line ${index + 1}: amounts must be positive — use the other column`);
    }
    if (debit.isZero() && credit.isZero()) {
      throw new LedgerError(`Line ${index + 1}: needs a debit or a credit`);
    }
    if (!debit.isZero() && !credit.isZero()) {
      throw new LedgerError(`Line ${index + 1}: cannot be both a debit and a credit`);
    }
    debits = debits.plus(debit);
    credits = credits.plus(credit);
  }

  if (!debits.equals(credits)) {
    throw new LedgerError('Entry is out of balance', {
      debits: debits.toFixed(2),
      credits: credits.toFixed(2),
      difference: debits.minus(credits).toFixed(2),
    });
  }
  return { debits, credits };
}

/**
 * The single door into the ledger. Every module — invoicing, bills, payroll,
 * inventory — posts through here so the balance, period and audit rules are
 * enforced in exactly one place.
 */
export async function postJournalEntry(tx: Prisma.TransactionClient, input: PostEntryInput) {
  const currency = input.currency ?? 'PHP';
  const rate = money(input.exchangeRate ?? 1);
  const post = input.post ?? true;

  validateBalanced(input.lines, currency);

  if (post) {
    await assertPeriodOpen(tx, input.organizationId, input.entryDate, 'ACCOUNTANT');
  }

  const accountIds = [...new Set(input.lines.map((l) => l.accountId))];
  const accounts = await tx.account.findMany({
    where: { id: { in: accountIds }, organizationId: input.organizationId },
    select: { id: true, isActive: true, type: true, name: true },
  });

  if (accounts.length !== accountIds.length) {
    throw new NotFoundError('One or more accounts');
  }
  const inactive = accounts.find((a) => !a.isActive);
  if (inactive) {
    throw new LedgerError(`Account "${inactive.name}" is archived and cannot be posted to`);
  }

  const entryNumber = await drawDocumentNumber(tx, {
    organizationId: input.organizationId,
    branchId: input.branchId ?? null,
    documentType: 'JOURNAL_ENTRY',
  });

  const entry = await tx.journalEntry.create({
    data: {
      organizationId: input.organizationId,
      branchId: input.branchId ?? null,
      entryNumber,
      entryDate: input.entryDate,
      status: post ? 'POSTED' : 'DRAFT',
      source: input.source ?? 'MANUAL',
      sourceType: input.sourceType ?? null,
      sourceId: input.sourceId ?? null,
      memo: input.memo ?? null,
      currency,
      exchangeRate: rate.toString(),
      postedAt: post ? new Date() : null,
      postedById: post ? (input.userId ?? null) : null,
      createdById: input.userId ?? null,
      lines: {
        create: input.lines.map((line, index) => {
          const debit = roundMoney(line.debit ?? 0, currency);
          const credit = roundMoney(line.credit ?? 0, currency);
          return {
            lineNumber: index + 1,
            accountId: line.accountId,
            debit: debit.toString(),
            credit: credit.toString(),
            baseDebit: roundMoney(debit.times(rate)).toString(),
            baseCredit: roundMoney(credit.times(rate)).toString(),
            description: line.description ?? null,
            contactId: line.contactId ?? null,
            itemId: line.itemId ?? null,
            branchId: line.branchId ?? input.branchId ?? null,
            taxCodeId: line.taxCodeId ?? null,
          };
        }),
      },
    },
    include: { lines: true },
  });

  if (post) await applyToCachedBalances(tx, entry.lines, accounts);

  return entry;
}

type CachedLine = { accountId: string; baseDebit: Prisma.Decimal; baseCredit: Prisma.Decimal };

async function applyToCachedBalances(
  tx: Prisma.TransactionClient,
  lines: CachedLine[],
  accounts: Array<{ id: string; type: AccountType }>,
) {
  const typeById = new Map(accounts.map((a) => [a.id, a.type]));
  const deltas = new Map<string, Decimal>();

  for (const line of lines) {
    const sign = normalBalanceSign(typeById.get(line.accountId)!);
    const signed = money(line.baseDebit).minus(money(line.baseCredit)).times(sign);
    deltas.set(line.accountId, (deltas.get(line.accountId) ?? money(0)).plus(signed));
  }

  for (const [accountId, delta] of deltas) {
    if (delta.isZero()) continue;
    await tx.account.update({
      where: { id: accountId },
      data: { cachedBalance: { increment: delta.toString() as unknown as number } },
    });
  }
}

/**
 * Corrections never mutate a posted entry. We post a mirror-image entry and
 * mark the original REVERSED, so the audit trail shows both sides.
 */
export async function reverseJournalEntry(params: {
  organizationId: string;
  journalEntryId: string;
  reversalDate?: Date;
  memo?: string;
  userId: string;
}) {
  return prisma.$transaction(async (tx) => {
    const original = await tx.journalEntry.findFirst({
      where: { id: params.journalEntryId, organizationId: params.organizationId },
      include: { lines: true, reversedBy: true },
    });

    if (!original) throw new NotFoundError('Journal entry');
    if (original.status !== 'POSTED') {
      throw new LedgerError(`Only posted entries can be reversed (this one is ${original.status})`);
    }
    if (original.reversedBy) {
      throw new LedgerError(`Entry ${original.entryNumber} was already reversed`);
    }

    const reversal = await postJournalEntry(tx, {
      organizationId: original.organizationId,
      branchId: original.branchId,
      entryDate: params.reversalDate ?? new Date(),
      source: original.source,
      sourceType: original.sourceType,
      sourceId: original.sourceId,
      memo: params.memo ?? `Reversal of ${original.entryNumber}`,
      currency: original.currency,
      exchangeRate: original.exchangeRate.toString(),
      userId: params.userId,
      // Swap the columns — that is the whole reversal.
      lines: original.lines.map((line) => ({
        accountId: line.accountId,
        debit: line.credit.toString(),
        credit: line.debit.toString(),
        description: line.description,
        contactId: line.contactId,
        itemId: line.itemId,
        branchId: line.branchId,
        taxCodeId: line.taxCodeId,
      })),
    });

    await tx.journalEntry.update({
      where: { id: reversal.id },
      data: { reversalOfId: original.id },
    });
    await tx.journalEntry.update({
      where: { id: original.id },
      data: { status: 'REVERSED' },
    });

    return reversal;
  });
}

/** Resolves a system account (AR, AP, output VAT...) by its stable key. */
export async function requireSystemAccount(
  tx: Prisma.TransactionClient,
  organizationId: string,
  systemKey: string,
) {
  const account = await tx.account.findFirst({
    where: { organizationId, systemKey },
    select: { id: true, name: true },
  });
  if (!account) {
    throw new LedgerError(
      `Missing system account "${systemKey}". Re-run the chart of accounts setup.`,
    );
  }
  return account;
}
