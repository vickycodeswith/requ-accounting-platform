import { describe, expect, it } from 'vitest';
import { allocateProportionally, computeTax, computeWithholding, roundMoney } from '@requ/shared';

describe('VAT computation', () => {
  it('adds 12% to a VAT-exclusive price', () => {
    const result = computeTax(1000, 12);
    expect(result.net.toFixed(2)).toBe('1000.00');
    expect(result.tax.toFixed(2)).toBe('120.00');
    expect(result.gross.toFixed(2)).toBe('1120.00');
  });

  it('extracts 12% from a VAT-inclusive price', () => {
    const result = computeTax(1120, 12, { inclusive: true });
    expect(result.net.toFixed(2)).toBe('1000.00');
    expect(result.tax.toFixed(2)).toBe('120.00');
    expect(result.gross.toFixed(2)).toBe('1120.00');
  });

  it('keeps net + tax equal to gross on amounts that do not divide evenly', () => {
    const result = computeTax('1234.57', 12, { inclusive: true });
    expect(result.net.plus(result.tax).toFixed(2)).toBe(result.gross.toFixed(2));
  });

  it('handles zero-rated and exempt sales', () => {
    expect(computeTax(5000, 0).tax.toFixed(2)).toBe('0.00');
  });
});

describe('expanded withholding tax', () => {
  it('withholds on the VAT-exclusive amount', () => {
    // 2% EWT on a 10,000 net service fee.
    expect(computeWithholding(10_000, 2).toFixed(2)).toBe('200.00');
  });
});

describe('proportional allocation', () => {
  it('distributes landed cost without losing a centavo', () => {
    const parts = allocateProportionally(1000, [1, 1, 1]);
    const sum = parts.reduce((s, p) => s.plus(p), roundMoney(0));
    expect(sum.toFixed(2)).toBe('1000.00');
    // Largest-remainder puts the odd centavo on the first line.
    expect(parts.map((p) => p.toFixed(2))).toEqual(['333.34', '333.33', '333.33']);
  });

  it('weights by value', () => {
    const parts = allocateProportionally('500.00', [3000, 1000, 1000]);
    expect(parts.map((p) => p.toFixed(2))).toEqual(['300.00', '100.00', '100.00']);
  });

  it('returns zeros when every weight is zero', () => {
    expect(allocateProportionally(100, [0, 0]).map((p) => p.toFixed(2))).toEqual(['0.00', '0.00']);
  });
});
