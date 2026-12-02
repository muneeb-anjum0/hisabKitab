import { describe, expect, it } from 'vitest';
import { inspectFundConversion } from './fundConversion';

const ledger = () => ({
  uid: 'owner',
  complete: true,
  funds: [
    { id: 'a', ownerId: 'owner' },
    { id: 'b', ownerId: 'owner', archived: true },
  ],
  memberships: [
    { fundId: 'a', userId: 'owner' },
    { fundId: 'b', userId: 'owner' },
  ],
  allocations: [
    { fundId: 'a', amount: 5000 },
    { fundId: 'b', amount: 5000 },
  ],
  transactions: [{ id: 'expense', fundId: 'a', type: 'expense', amount: 1000 }],
});

describe('fund conversion preflight', () => {
  it('includes both active and archived fund balances', () => {
    expect(inspectFundConversion(ledger())).toMatchObject({
      totalRemaining: 9000,
      fundCount: 2,
      archivedCount: 1,
    });
  });
  it('rejects incomplete snapshots', () => {
    expect(() => inspectFundConversion({ ...ledger(), complete: false })).toThrow(
      'complete ledger',
    );
  });
  it('rejects other people’s shared records and funds', () => {
    const data = ledger();
    data.memberships.push({ fundId: 'a', userId: 'another' });
    expect(() => inspectFundConversion(data)).toThrow('Shared funds');
    data.memberships.pop();
    data.funds[0].ownerId = 'another';
    expect(() => inspectFundConversion(data)).toThrow('owned by another');
  });
  it('rejects broken transfer pairs', () => {
    const data = ledger();
    data.transactions.push({
      id: 't1',
      type: 'transfer',
      fundId: 'a',
      counterpartyFundId: 'b',
      counterpartyId: 't2',
      linkId: 'link',
      amount: -50,
    });
    expect(() => inspectFundConversion(data)).toThrow('transfer is incomplete');
    data.transactions.push({
      id: 't2',
      type: 'transfer',
      fundId: 'b',
      counterpartyFundId: 'a',
      counterpartyId: 't1',
      linkId: 'link',
      amount: 50,
    });
    expect(inspectFundConversion(data).totalRemaining).toBe(9000);
  });
});

it('plans a transfer of history without mutating the original ledger', async () => {
  const { buildFundConversionPlan } = await import('./fundConversion');
  const data = ledger();
  data.funds[0].name = 'Personal';
  data.funds[1].name = 'Archived';
  const plan = buildFundConversionPlan(data, 'main-book');
  expect(plan.allocations.map((item) => item.fundId)).toEqual(['main-book', 'main-book']);
  expect(plan.expenses[0]).toMatchObject({ fundId: 'main-book', originalFundName: 'Personal' });
  expect(data.allocations[0].fundId).toBe('a');
  expect(plan.totalRemaining).toBe(9000);
});
