import Decimal from 'decimal.js';

// Accounting math is done in Decimal, never in JS numbers. Values cross the
// wire as strings and are only formatted for display at the very edge.
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type MoneyInput = string | number | Decimal;

export const money = (value: MoneyInput = 0): Decimal => new Decimal(value ?? 0);

/** Round to the currency's minor unit (2 dp for PHP/USD, 0 for JPY). */
export const roundMoney = (value: MoneyInput, currency = 'PHP'): Decimal =>
  money(value).toDecimalPlaces(minorUnits(currency), Decimal.ROUND_HALF_UP);

export const minorUnits = (currency: string): number =>
  ({ JPY: 0, KRW: 0, VND: 0 })[currency.toUpperCase()] ?? 2;

export const formatMoney = (value: MoneyInput, currency = 'PHP', locale = 'en-PH'): string =>
  new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: minorUnits(currency),
  }).format(money(value).toNumber());

export const isZero = (value: MoneyInput): boolean => money(value).isZero();

/**
 * Split a total across weights so the parts always sum back to the total —
 * the largest-remainder method. Used for landed cost, discounts, and
 * allocating a lump-sum payment across invoices.
 */
export function allocateProportionally(
  total: MoneyInput,
  weights: MoneyInput[],
  currency = 'PHP',
): Decimal[] {
  const dp = minorUnits(currency);
  const totalDec = roundMoney(total, currency);
  const weightSum = weights.reduce<Decimal>((sum, w) => sum.plus(money(w)), money(0));
  if (weightSum.isZero()) return weights.map(() => money(0));

  const raw = weights.map((w) => totalDec.times(money(w)).dividedBy(weightSum));
  const floored = raw.map((r) => r.toDecimalPlaces(dp, Decimal.ROUND_DOWN));
  let remainder = totalDec.minus(floored.reduce((s, f) => s.plus(f), money(0)));

  const step = new Decimal(10).pow(-dp);
  const order = raw
    .map((r, index) => ({ index, frac: r.minus(floored[index]!) }))
    .sort((a, b) => b.frac.comparedTo(a.frac));

  for (const { index } of order) {
    if (remainder.lessThanOrEqualTo(0)) break;
    floored[index] = floored[index]!.plus(step);
    remainder = remainder.minus(step);
  }
  return floored;
}
