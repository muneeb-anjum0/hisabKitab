import { describe, expect, it } from 'vitest';
import { formatAmountInput, normalizeAmountInput } from './amountInput';
describe('amount input formatting', () => {
  it('groups digits without changing the underlying number', () => {
    expect(formatAmountInput('1500000')).toBe('1,500,000');
    expect(normalizeAmountInput('1,500,000')).toBe('1500000');
  });
  it('preserves a decimal in progress and up to two decimal places', () => {
    expect(formatAmountInput('1000.')).toBe('1,000.');
    expect(formatAmountInput('1000.50')).toBe('1,000.50');
    expect(normalizeAmountInput('1,000.567')).toBe('1000.56');
  });
  it('handles empty values and pasted non-numeric characters', () => {
    expect(formatAmountInput('')).toBe('');
    expect(normalizeAmountInput('Rs. 1,234')).toBe('1234');
  });
});
