import { type Prisma, prisma } from '@requ/db';
import { money, roundMoney, type RecordPaymentInput } from '@requ/shared';
import { LedgerError, NotFoundError } from '../../lib/errors.js';
import { postJournalEntry, requireSystemAccount } from '../ledger/ledger.service.js';
import { drawDocumentNumber } from '../ledger/numbering.service.js';

/**
 * Records a customer receipt or supplier payment and applies it to open
 * documents. Anything unapplied stays on the contact as a credit, which is how
 * advances and overpayments are handled without a separate document type.
 *
 * Customer receipt with EWT withheld by the customer:
 *   Dr Cash/Bank                     amount received
 *   Dr Creditable Withholding Tax    amount withheld
 *       Cr Accounts Receivable         invoice total settled
 */
export async function recordPayment(params: {
  organizationId: string;
  branchId: string | null;
  userId: string;
  input: RecordPaymentInput;
}) {
  const { organizationId, branchId, userId, input } = params;
  const amount = money(input.amount);
  const withheld = money(input.withholdingAmount ?? 0);

  if (amount.lessThanOrEqualTo(0)) throw new LedgerError('Payment amount must be positive');

  const allocatedTotal = input.allocations.reduce((sum, a) => sum.plus(money(a.amount)), money(0));
  const settled = amount.plus(withheld);
  if (allocatedTotal.greaterThan(settled)) {
    throw new LedgerError('Allocations exceed the payment amount', {
      payment: settled.toFixed(2),
      allocated: allocatedTotal.toFixed(2),
    });
  }

  return prisma.$transaction(async (tx) => {
    const contact = await tx.contact.findFirst({ where: { id: input.contactId, organizationId } });
    if (!contact) throw new NotFoundError('Contact');

    const cashAccountId = await resolveCashAccount(tx, organizationId, input.bankAccountId);
    const paymentNumber = await drawDocumentNumber(tx, {
      organizationId,
      branchId,
      documentType: 'PAYMENT',
    });

    const received = input.direction === 'RECEIVED';
    const control = await requireSystemAccount(
      tx,
      organizationId,
      received ? 'accounts_receivable' : 'accounts_payable',
    );

    const lines: Array<Record<string, unknown>> = received
      ? [
          { accountId: cashAccountId, debit: amount.toString(), contactId: contact.id },
          { accountId: control.id, credit: settled.toString(), contactId: contact.id },
        ]
      : [
          { accountId: control.id, debit: settled.toString(), contactId: contact.id },
          { accountId: cashAccountId, credit: amount.toString(), contactId: contact.id },
        ];

    if (!withheld.isZero()) {
      const whtAccount = await requireSystemAccount(
        tx,
        organizationId,
        received ? 'creditable_wht' : 'withholding_tax_payable',
      );
      lines.push(
        received
          ? { accountId: whtAccount.id, debit: withheld.toString(), contactId: contact.id }
          : { accountId: whtAccount.id, credit: withheld.toString(), contactId: contact.id },
      );
    }

    const entry = await postJournalEntry(tx, {
      organizationId,
      branchId,
      entryDate: new Date(input.paymentDate),
      source: received ? 'INVOICE_PAYMENT' : 'BILL_PAYMENT',
      sourceType: 'payment',
      memo: `${received ? 'Receipt from' : 'Payment to'} ${contact.displayName}`,
      userId,
      lines: lines as never,
    });

    const payment = await tx.payment.create({
      data: {
        organizationId,
        contactId: contact.id,
        direction: input.direction,
        paymentNumber,
        paymentDate: new Date(input.paymentDate),
        method: input.method,
        reference: input.reference ?? null,
        amount: amount.toString(),
        withholdingAmount: withheld.toString(),
        unappliedAmount: settled.minus(allocatedTotal).toString(),
        bankAccountId: input.bankAccountId ?? null,
        journalEntryId: entry.id,
        allocations: {
          create: input.allocations.map((allocation) => ({
            invoiceId: allocation.invoiceId ?? null,
            billId: allocation.billId ?? null,
            amount: money(allocation.amount).toString(),
          })),
        },
      },
      include: { allocations: true },
    });

    await tx.journalEntry.update({
      where: { id: entry.id },
      data: { sourceId: payment.id },
    });

    for (const allocation of payment.allocations) {
      if (allocation.invoiceId) await applyToInvoice(tx, allocation.invoiceId, allocation.amount);
      if (allocation.billId) await applyToBill(tx, allocation.billId, allocation.amount);
    }

    return payment;
  });
}

async function resolveCashAccount(
  tx: Prisma.TransactionClient,
  organizationId: string,
  bankAccountId?: string,
) {
  if (!bankAccountId) {
    const cash = await requireSystemAccount(tx, organizationId, 'cash_on_hand');
    return cash.id;
  }
  const bank = await tx.bankAccount.findFirst({
    where: { id: bankAccountId, organizationId },
    select: { accountId: true },
  });
  if (!bank) throw new NotFoundError('Bank account');
  return bank.accountId;
}

async function applyToInvoice(
  tx: Prisma.TransactionClient,
  invoiceId: string,
  amount: Prisma.Decimal,
) {
  const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  if (invoice.status === 'VOID') throw new LedgerError('Cannot pay a voided invoice');

  const paid = roundMoney(money(invoice.amountPaid).plus(money(amount)), invoice.currency);
  const balance = roundMoney(money(invoice.total).minus(paid), invoice.currency);

  if (balance.isNegative()) {
    throw new LedgerError(`Payment exceeds the balance of invoice ${invoice.invoiceNumber}`, {
      balanceDue: invoice.balanceDue.toFixed(2),
      applied: money(amount).toFixed(2),
    });
  }

  await tx.invoice.update({
    where: { id: invoiceId },
    data: {
      amountPaid: paid.toString(),
      balanceDue: balance.toString(),
      status: balance.isZero() ? 'PAID' : 'PARTIALLY_PAID',
    },
  });
}

async function applyToBill(tx: Prisma.TransactionClient, billId: string, amount: Prisma.Decimal) {
  const bill = await tx.bill.findUniqueOrThrow({ where: { id: billId } });
  const paid = roundMoney(money(bill.amountPaid).plus(money(amount)), bill.currency);
  const balance = roundMoney(money(bill.total).minus(paid), bill.currency);

  if (balance.isNegative()) {
    throw new LedgerError(`Payment exceeds the balance of bill ${bill.billNumber}`);
  }

  await tx.bill.update({
    where: { id: billId },
    data: {
      amountPaid: paid.toString(),
      balanceDue: balance.toString(),
      status: balance.isZero() ? 'PAID' : 'PARTIALLY_PAID',
    },
  });
}
