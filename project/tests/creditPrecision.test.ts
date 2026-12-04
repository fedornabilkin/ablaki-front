import { describe, expect, it } from 'vitest';
import { creditAmount, creditUnits, investmentAmount } from '../src/entities/world/credits';

describe('credit precision at the ledger limit', () => {
  it('distinguishes the last two representable balances by one minimum unit', () => {
    const limit = creditAmount('900000000000000.0000');
    const previous = creditAmount('899999999999999.9999');
    expect(creditUnits(limit) - creditUnits(previous)).toBe(1n);
    expect(() => creditAmount('900000000000000.0001')).toThrow('invalid-credit-amount');
  });
  it('normalizes an investment without losing its fractional units', () => {
    expect(investmentAmount('899999999999999.999')).toBe('899999999999999.9990');
    expect(() => investmentAmount('0.0000')).toThrow('invalid-investment-amount');
  });
});
