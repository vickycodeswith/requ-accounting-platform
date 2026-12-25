import { type Prisma, prisma } from '@requ/db';
import { computeTax, money, roundMoney, type CreateInvoiceInput } from '@requ/shared';
import { BadRequestError, LedgerError, NotFoundError } from '../../lib/errors.js';
import {
  type PostLineInput,
  postJournalEntry,
  requireSystemAccount,
} from '../ledger/ledger.service.js';
import { drawDocumentNumber } from '../ledger/numbering.service.js';

type LineComputation = {
  lineNumber: number;
  itemId: string | null;
  description: string;
  quantity: string;
  unitPrice: string;
  discountPercent: string;
  taxCodeId: string | null;
  taxAmount: string;
  lineTotal: string;
  accountId: string | null;
};

/**
 * Computes line and document totals. Tax is computed per line (not on the
 * document subtotal) so mixed VAT / zero-rated / exempt invoices are correct,
 * which BIR summary reports require.
 */
export async function computeInvoiceTotals(
  tx: Prisma.TransactionClient,
  organizationId: string,
  input: Pick<CreateInvoiceInput, 'lines' | 'currency'>,
) {
  const currency = input.currency ?? 'PHP';
  const taxCodeIds = [...new Set(input.lines.map((l) => l.taxCodeId).filter(Boolean))] as string[];
  const taxCodes = await tx.taxCode.findMany({
    where: { id: { in: taxCodeIds }, organizationId },
  });
  const taxById = new Map(taxCodes.map((t) => [t.id, t]));

  const itemIds = [...new Set(input.lines.map((l) => l.itemId).filter(Boolean))] as string[];
  const items = await tx.item.findMany({
    where: { id: { in: itemIds }, organizationId },
    select: { id: true, incomeAccountId: true, type: true, averageCost: true, inventoryAccountId: true },
  });
  const itemById = new Map(items.map((i) => [i.id, i]));

  let subtotal = money(0);
  let discountTotal = money(0);
  let taxTotal = money(0);

  const lines: LineComputation[] = input.lines.map((line, index) => {
    const quantity = money(line.quantity ?? 1);
    const unitPrice = money(line.unitPrice);
    const gross = quantity.times(unitPrice);
    const discount = roundMoney(gross.times(money(line.discountPercent ?? 0).dividedBy(100)), currency);
    const net = roundMoney(gross.minus(discount), currency);

    const taxCode = line.taxCodeId ? taxById.get(line.taxCodeId) : undefined;
    if (line.taxCodeId && !taxCode) throw new NotFoundError(`Tax code ${line.taxCodeId}`);

    const computed = taxCode
      ? computeTax(net, taxCode.rate.toString(), { inclusive: taxCode.isInclusive, currency })
      : { net, tax: money(0), gross: net };

    subtotal = subtotal.plus(computed.net);
    discountTotal = discountTotal.plus(discount);
    taxTotal = taxTotal.plus(computed.tax);

    return {
      lineNumber: index + 1,
      itemId: line.itemId ?? null,
      description: line.description,
      quantity: quantity.toString(),
      unitPrice: unitPrice.toString(),
      discountPercent: money(line.discountPercent ?? 0).toString(),
      taxCodeId: line.taxCodeId ?? null,
      taxAmount: computed.tax.toString(),
      lineTotal: computed.net.toString(),
      accountId: line.accountId ?? itemById.get(line.itemId ?? '')?.incomeAccountId ?? null,
    };
  });

  return {
    lines,
    subtotal: roundMoney(subtotal, currency),
    discountTotal: roundMoney(discountTotal, currency),
    taxTotal: roundMoney(taxTotal, currency),
    total: roundMoney(subtotal.plus(taxTotal), currency),
    itemById,
  };
}

export async function createInvoice(params: {
  organizationId: string;
  userId: string;
  input: CreateInvoiceInput;
}) {
  const { organizationId, userId, input } = params;

  if (new Date(input.dueDate) < new Date(input.issueDate)) {
    throw new BadRequestError('Due date cannot be before the issue date');
  }

  return prisma.$transaction(async (tx) => {
    const contact = await tx.contact.findFirst({
      where: { id: input.contactId, organizationId, isCustomer: true },
    });
    if (!contact) throw new NotFoundError('Customer');

    const totals = await computeInvoiceTotals(tx, organizationId, input);
    const invoiceNumber = await drawDocumentNumber(tx, {
      organizationId,
      branchId: input.branchId,
      documentType: 'SALES_INVOICE',
    });

    return tx.invoice.create({
      data: {
        organizationId,
        branchId: input.branchId,
        contactId: input.contactId,
        invoiceNumber,
        reference: input.reference ?? null,
        status: 'DRAFT',
        issueDate: new Date(input.issueDate),
        dueDate: new Date(input.dueDate),
        currency: input.currency ?? 'PHP',
        exchangeRate: input.exchangeRate ?? '1',
        subtotal: totals.subtotal.toString(),
        discountTotal: totals.discountTotal.toString(),
        taxTotal: totals.taxTotal.toString(),
        total: totals.total.toString(),
        balanceDue: totals.total.toString(),
        notes: input.notes ?? null,
        terms: input.terms ?? null,
        createdById: userId,
        lines: { create: totals.lines },
      },
      include: { lines: true, contact: true },
    });
  });
}

/**
 * Issuing is what makes an invoice real: it hits the ledger.
 *
 *   Dr Accounts Receivable        total
 *       Cr Revenue (per line)       net
 *       Cr Output VAT               tax
 *
 * Inventory items additionally post COGS at moving-average cost and reduce
 * stock, so gross margin is right the moment the invoice goes out.
 */
export async function issueInvoice(params: {
  organizationId: string;
  invoiceId: string;
  userId: string;
}) {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findFirst({
      where: { id: params.invoiceId, organizationId: params.organizationId },
      include: { lines: { include: { item: true, taxCode: true } } },
    });

    if (!invoice) throw new NotFoundError('Invoice');
    if (invoice.status !== 'DRAFT') {
      throw new LedgerError(`Invoice ${invoice.invoiceNumber} is already ${invoice.status}`);
    }

    const receivable = await requireSystemAccount(tx, params.organizationId, 'accounts_receivable');
    const defaultRevenue = await requireSystemAccount(tx, params.organizationId, 'sales_revenue');
    const outputVat = await requireSystemAccount(tx, params.organizationId, 'output_vat');

    const lines: PostLineInput[] = [
      {
        accountId: receivable.id,
        debit: invoice.total.toString(),
        description: `Invoice ${invoice.invoiceNumber}`,
        contactId: invoice.contactId,
      },
      ...invoice.lines.map((line) => ({
        accountId: line.accountId ?? line.item?.incomeAccountId ?? defaultRevenue.id,
        credit: line.lineTotal.toString(),
        description: line.description,
        itemId: line.itemId,
        contactId: invoice.contactId,
        taxCodeId: line.taxCodeId,
      })),
    ];

    const totalTax = invoice.lines.reduce(
      (sum, line) => sum.plus(money(line.taxAmount)),
      money(0),
    );
    if (!totalTax.isZero()) {
      lines.push({
        accountId: outputVat.id,
        credit: totalTax.toString(),
        description: `Output VAT — ${invoice.invoiceNumber}`,
        contactId: invoice.contactId,
      });
    }

    const entry = await postJournalEntry(tx, {
      organizationId: params.organizationId,
      branchId: invoice.branchId,
      entryDate: invoice.issueDate,
      source: 'INVOICE',
      sourceType: 'invoice',
      sourceId: invoice.id,
      memo: `Invoice ${invoice.invoiceNumber}`,
      currency: invoice.currency,
      exchangeRate: invoice.exchangeRate.toString(),
      userId: params.userId,
      lines,
    });

    await postCostOfGoodsSold(tx, invoice, params.userId);

    return tx.invoice.update({
      where: { id: invoice.id },
      data: { status: 'SENT', sentAt: new Date(), journalEntryId: entry.id },
      include: { lines: true },
    });
  });
}

type InvoiceWithLines = Prisma.InvoiceGetPayload<{
  include: { lines: { include: { item: true } } };
}>;

async function postCostOfGoodsSold(
  tx: Prisma.TransactionClient,
  invoice: InvoiceWithLines,
  userId: string,
) {
  const stockLines = invoice.lines.filter((line) => line.item?.type === 'INVENTORY');
  if (stockLines.length === 0) return;

  const cogsAccount = await requireSystemAccount(tx, invoice.organizationId, 'cogs');
  const inventoryAccount = await requireSystemAccount(tx, invoice.organizationId, 'inventory');

  let totalCost = money(0);
  const costLines: PostLineInput[] = [];

  for (const line of stockLines) {
    const cost = roundMoney(money(line.item!.averageCost).times(money(line.quantity)));
    if (cost.isZero()) continue;
    totalCost = totalCost.plus(cost);

    costLines.push({ accountId: cogsAccount.id, debit: cost.toString(), itemId: line.itemId! });

    await tx.stockMovement.create({
      data: {
        organizationId: invoice.organizationId,
        itemId: line.itemId!,
        branchId: invoice.branchId,
        type: 'SALE',
        movementDate: invoice.issueDate,
        quantity: money(line.quantity).negated().toString(),
        unitCost: line.item!.averageCost.toString(),
        sourceType: 'invoice',
        sourceId: invoice.id,
      },
    });

    await tx.inventoryLevel.upsert({
      where: { itemId_branchId: { itemId: line.itemId!, branchId: invoice.branchId } },
      update: { quantityOnHand: { decrement: Number(line.quantity) } },
      create: {
        itemId: line.itemId!,
        branchId: invoice.branchId,
        quantityOnHand: money(line.quantity).negated().toString(),
      },
    });
  }

  if (totalCost.isZero()) return;

  await postJournalEntry(tx, {
    organizationId: invoice.organizationId,
    branchId: invoice.branchId,
    entryDate: invoice.issueDate,
    source: 'COGS',
    sourceType: 'invoice',
    sourceId: invoice.id,
    memo: `COGS — ${invoice.invoiceNumber}`,
    userId,
    lines: [
      ...costLines,
      { accountId: inventoryAccount.id, credit: totalCost.toString() },
    ],
  });
}
