import Decimal from 'decimal.js';
import { money, roundMoney } from './money';

export type TaxComputation = {
  /** VAT-exclusive base the tax is computed on. */
  net: Decimal;
  tax: Decimal;
  gross: Decimal;
};

/**
 * PH VAT: prices may be quoted VAT-inclusive (the common retail case) or
 * VAT-exclusive (typical for B2B quotations). Inclusive prices are grossed
 * down: net = gross / 1.12, VAT = gross - net.
 */
export function computeTax(
  amount: Decimal | string | number,
  ratePercent: Decimal | string | number,
  { inclusive = false, currency = 'PHP' } = {},
): TaxComputation {
  const value = money(amount);
  const rate = money(ratePercent).dividedBy(100);

  if (inclusive) {
    const net = roundMoney(value.dividedBy(rate.plus(1)), currency);
    return { net, tax: roundMoney(value.minus(net), currency), gross: roundMoney(value, currency) };
  }
  const tax = roundMoney(value.times(rate), currency);
  return { net: roundMoney(value, currency), tax, gross: roundMoney(value.plus(tax), currency) };
}

/**
 * Expanded withholding tax is withheld by the payer on the VAT-exclusive
 * amount, then remitted to the BIR — it reduces cash paid, not the expense.
 */
export function computeWithholding(
  netAmount: Decimal | string | number,
  ratePercent: Decimal | string | number,
  currency = 'PHP',
): Decimal {
  return roundMoney(money(netAmount).times(money(ratePercent).dividedBy(100)), currency);
}

export const PH_VAT_RATE = 12;
