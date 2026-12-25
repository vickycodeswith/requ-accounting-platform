import Decimal from 'decimal.js';
import { type AccountSubtype, type AccountType, prisma } from '@requ/db';
import { money } from '@requ/shared';
import { normalBalanceSign } from '../ledger/ledger.service.js';

export type ReportFilters = {
  organizationId: string;
  from: Date;
  to: Date;
  /** Empty = consolidated across all branches. */
  branchIds?: string[];
};

type AccountBalance = {
  accountId: string;
  code: string;
  name: string;
  type: AccountType;
  subtype: AccountSubtype;
  debit: Decimal;
  credit: Decimal;
  /** Positive in the account's natural direction. */
  balance: Decimal;
};

/**
 * All statements are derived from journal_lines rather than from cached
 * balances, so a report can always be reproduced from the ledger alone —
 * that is what makes the audit trail meaningful.
 */
async function accountBalances(filters: ReportFilters): Promise<AccountBalance[]> {
  const grouped = await prisma.journalLine.groupBy({
    by: ['accountId'],
    where: {
      journalEntry: {
        organizationId: filters.organizationId,
        status: { in: ['POSTED', 'REVERSED'] },
        entryDate: { gte: filters.from, lte: filters.to },
      },
      ...(filters.branchIds?.length ? { branchId: { in: filters.branchIds } } : {}),
    },
    _sum: { baseDebit: true, baseCredit: true },
  });

  if (grouped.length === 0) return [];

  const accounts = await prisma.account.findMany({
    where: { id: { in: grouped.map((g) => g.accountId) } },
    select: { id: true, code: true, name: true, type: true, subtype: true },
  });
  const byId = new Map(accounts.map((a) => [a.id, a]));

  return grouped
    .map((row) => {
      const account = byId.get(row.accountId)!;
      const debit = money(row._sum.baseDebit ?? 0);
      const credit = money(row._sum.baseCredit ?? 0);
      return {
        accountId: row.accountId,
        code: account.code,
        name: account.name,
        type: account.type,
        subtype: account.subtype,
        debit,
        credit,
        balance: debit.minus(credit).times(normalBalanceSign(account.type)),
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
}

export async function trialBalance(filters: ReportFilters) {
  const rows = await accountBalances(filters);
  const totalDebit = rows.reduce((s, r) => s.plus(r.debit), money(0));
  const totalCredit = rows.reduce((s, r) => s.plus(r.credit), money(0));

  return {
    rows: rows.map((r) => ({
      accountId: r.accountId,
      code: r.code,
      name: r.name,
      type: r.type,
      debit: r.debit.toFixed(2),
      credit: r.credit.toFixed(2),
    })),
    totals: { debit: totalDebit.toFixed(2), credit: totalCredit.toFixed(2) },
    // Should always be true; if it ever is not, the ledger has been corrupted.
    isBalanced: totalDebit.equals(totalCredit),
  };
}

const PL_SECTIONS: Array<{ key: string; label: string; subtypes: AccountSubtype[] }> = [
  { key: 'revenue', label: 'Revenue', subtypes: ['OPERATING_REVENUE'] },
  { key: 'cogs', label: 'Cost of Goods Sold', subtypes: ['COST_OF_GOODS_SOLD'] },
  {
    key: 'operatingExpenses',
    label: 'Operating Expenses',
    subtypes: ['OPERATING_EXPENSE', 'PAYROLL_EXPENSE', 'DEPRECIATION_EXPENSE'],
  },
  { key: 'otherIncome', label: 'Other Income', subtypes: ['OTHER_INCOME'] },
  { key: 'otherExpenses', label: 'Other Expenses', subtypes: ['OTHER_EXPENSE'] },
];

export async function profitAndLoss(filters: ReportFilters) {
  const rows = await accountBalances(filters);
  const section = (subtypes: AccountSubtype[]) => rows.filter((r) => subtypes.includes(r.subtype));
  const sum = (list: AccountBalance[]) => list.reduce((s, r) => s.plus(r.balance), money(0));

  const sections = PL_SECTIONS.map((definition) => {
    const lines = section(definition.subtypes);
    return {
      key: definition.key,
      label: definition.label,
      total: sum(lines).toFixed(2),
      lines: lines.map((l) => ({ code: l.code, name: l.name, amount: l.balance.toFixed(2) })),
    };
  });

  const byKey = (key: string) => money(sections.find((s) => s.key === key)?.total ?? 0);
  const grossProfit = byKey('revenue').minus(byKey('cogs'));
  const operatingIncome = grossProfit.minus(byKey('operatingExpenses'));
  const netIncome = operatingIncome.plus(byKey('otherIncome')).minus(byKey('otherExpenses'));

  return {
    period: { from: filters.from, to: filters.to },
    sections,
    summary: {
      grossProfit: grossProfit.toFixed(2),
      operatingIncome: operatingIncome.toFixed(2),
      netIncome: netIncome.toFixed(2),
    },
  };
}

export async function balanceSheet(params: { organizationId: string; asOf: Date; branchIds?: string[] }) {
  // Balance sheet is cumulative from inception, not period-scoped.
  const rows = await accountBalances({
    organizationId: params.organizationId,
    from: new Date('1900-01-01'),
    to: params.asOf,
    branchIds: params.branchIds,
  });

  const group = (type: AccountType) => {
    const lines = rows.filter((r) => r.type === type);
    return {
      total: lines.reduce((s, r) => s.plus(r.balance), money(0)),
      lines: lines.map((l) => ({
        code: l.code,
        name: l.name,
        subtype: l.subtype,
        amount: l.balance.toFixed(2),
      })),
    };
  };

  const assets = group('ASSET');
  const liabilities = group('LIABILITY');
  const equity = group('EQUITY');
  const revenue = group('REVENUE');
  const expenses = group('EXPENSE');

  // Current-year earnings are not in Retained Earnings until the year is closed,
  // so they are folded into equity here to make the sheet balance.
  const currentEarnings = revenue.total.minus(expenses.total);
  const totalEquity = equity.total.plus(currentEarnings);

  return {
    asOf: params.asOf,
    assets: { total: assets.total.toFixed(2), lines: assets.lines },
    liabilities: { total: liabilities.total.toFixed(2), lines: liabilities.lines },
    equity: {
      total: totalEquity.toFixed(2),
      lines: [
        ...equity.lines,
        { code: '—', name: 'Current Year Earnings', subtype: 'RETAINED_EARNINGS' as AccountSubtype, amount: currentEarnings.toFixed(2) },
      ],
    },
    checks: {
      isBalanced: assets.total.equals(liabilities.total.plus(totalEquity)),
      difference: assets.total.minus(liabilities.total.plus(totalEquity)).toFixed(2),
    },
  };
}

const AGING_BUCKETS = [
  { key: 'current', label: 'Current', min: -Infinity, max: 0 },
  { key: 'd1_30', label: '1–30 days', min: 1, max: 30 },
  { key: 'd31_60', label: '31–60 days', min: 31, max: 60 },
  { key: 'd61_90', label: '61–90 days', min: 61, max: 90 },
  { key: 'over90', label: 'Over 90 days', min: 91, max: Infinity },
];

export async function receivablesAging(params: {
  organizationId: string;
  asOf: Date;
  branchIds?: string[];
}) {
  const invoices = await prisma.invoice.findMany({
    where: {
      organizationId: params.organizationId,
      status: { in: ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] },
      issueDate: { lte: params.asOf },
      ...(params.branchIds?.length ? { branchId: { in: params.branchIds } } : {}),
    },
    include: { contact: { select: { id: true, displayName: true } } },
  });

  const byContact = new Map<string, { contactId: string; name: string; buckets: Record<string, Decimal>; total: Decimal }>();

  for (const invoice of invoices) {
    const balance = money(invoice.balanceDue);
    if (balance.isZero()) continue;

    const daysOverdue = Math.floor(
      (params.asOf.getTime() - invoice.dueDate.getTime()) / 86_400_000,
    );
    const bucket = AGING_BUCKETS.find((b) => daysOverdue >= b.min && daysOverdue <= b.max)!;

    const entry = byContact.get(invoice.contactId) ?? {
      contactId: invoice.contactId,
      name: invoice.contact.displayName,
      buckets: Object.fromEntries(AGING_BUCKETS.map((b) => [b.key, money(0)])),
      total: money(0),
    };
    entry.buckets[bucket.key] = entry.buckets[bucket.key]!.plus(balance);
    entry.total = entry.total.plus(balance);
    byContact.set(invoice.contactId, entry);
  }

  return {
    asOf: params.asOf,
    buckets: AGING_BUCKETS.map((b) => ({ key: b.key, label: b.label })),
    rows: [...byContact.values()].map((row) => ({
      contactId: row.contactId,
      name: row.name,
      total: row.total.toFixed(2),
      buckets: Object.fromEntries(
        Object.entries(row.buckets).map(([key, value]) => [key, value.toFixed(2)]),
      ),
    })),
  };
}

/** Sales by branch, item, or salesperson — the multi-branch drill-down. */
export async function salesBreakdown(
  filters: ReportFilters & { dimension: 'branch' | 'item' | 'contact' },
) {
  const dimensionField = { branch: 'branchId', item: 'itemId', contact: 'contactId' }[
    filters.dimension
  ] as 'branchId' | 'itemId' | 'contactId';

  const grouped = await prisma.journalLine.groupBy({
    by: [dimensionField],
    where: {
      account: { type: 'REVENUE', subtype: 'OPERATING_REVENUE' },
      journalEntry: {
        organizationId: filters.organizationId,
        status: 'POSTED',
        entryDate: { gte: filters.from, lte: filters.to },
      },
      ...(filters.branchIds?.length ? { branchId: { in: filters.branchIds } } : {}),
    },
    _sum: { baseCredit: true, baseDebit: true },
  });

  return grouped
    .map((row) => ({
      id: row[dimensionField],
      amount: money(row._sum.baseCredit ?? 0)
        .minus(money(row._sum.baseDebit ?? 0))
        .toFixed(2),
    }))
    .sort((a, b) => Number(b.amount) - Number(a.amount));
}
