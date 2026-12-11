import { describe, expect, it } from 'vitest';
import { recapStats } from './recapStats';

const expenses = [
  { type: 'expense', date: '2026-12-01', fundId: 'main', categoryId: 'food', amount: 100 },
  { type: 'expense', date: '2026-12-03', fundId: 'old', categoryId: 'removed', amount: 200 },
  { type: 'expense', date: '2026-11-10', fundId: 'old', amount: 50 },
  { type: 'transfer', date: '2026-12-04', fundId: 'main', amount: 900 },
];
const income = [
  { receivedAt: '2026-12-02', totalAmount: 500 },
  { receivedAt: '2026-11-01', totalAmount: 1000 },
];
const funds = [
  { id: 'main', name: 'Main Book' },
  { id: 'old', name: 'Travel', archived: true },
];

describe('Recap charts', () => {
  it('totals each income once, includes historical expenses, and excludes transfers', () => {
    const stats = recapStats('2026-12', expenses, income, funds, []);
    expect(stats.selected).toEqual({ month: '2026-12', received: 500, spent: 300 });
    expect(stats.trend.at(-2)).toEqual({ month: '2026-11', received: 1000, spent: 50 });
    expect(stats.byFund).toEqual([
      { id: 'old', name: 'Travel', value: 200 },
      { id: 'main', name: 'Main Book', value: 100 },
    ]);
  });
  it('hides fund comparisons in simple mode and category comparisons with no categories', () => {
    const stats = recapStats('2026-12', expenses, income, funds, [], false);
    expect(stats.byFund).toEqual([]);
    expect(stats.byCategory).toEqual([]);
  });
  it('uses Uncategorized for missing categories only alongside actual category spending', () => {
    expect(
      recapStats('2026-12', expenses, income, funds, [{ id: 'food', name: 'Food' }]).byCategory,
    ).toEqual([
      { id: 'uncategorized', name: 'Uncategorized', value: 200 },
      { id: 'food', name: 'Food', value: 100 },
    ]);
    expect(
      recapStats('2026-12', expenses, income, funds, [{ id: 'unused', name: 'Unused' }]).byCategory,
    ).toEqual([]);
  });
  it('omits breakdowns that only repeat a single total', () => {
    const stats = recapStats('2026-12', expenses.slice(0, 1), income, funds, [
      { id: 'food', name: 'Food' },
    ]);
    expect(stats.byFund).toEqual([]);
    expect(stats.byCategory).toEqual([]);
  });
  it('fills empty months and crosses year boundaries in chronological order', () => {
    const stats = recapStats('2027-02', [], [], [], []);
    expect(stats.trend.map((entry) => entry.month)).toEqual([
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
    expect(stats.trend.every((entry) => entry.received === 0 && entry.spent === 0)).toBe(true);
  });
});
