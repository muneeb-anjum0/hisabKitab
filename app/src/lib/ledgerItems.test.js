import { describe, expect, it } from 'vitest';
import {
  activityItems,
  recentTransactions,
  activeFundActivity,
  activeMonthlyTotals,
} from './ledgerItems';

const transferPair = [
  {
    id: 'transfer-out',
    type: 'transfer',
    linkId: 'transfer-1',
    transferDirection: 'out',
    amount: -500,
    date: '2026-09-16',
    createdAt: '2026-09-16T10:00:00.000Z',
  },
  {
    id: 'transfer-in',
    type: 'transfer',
    linkId: 'transfer-1',
    transferDirection: 'in',
    amount: 500,
    date: '2026-09-16',
    createdAt: '2026-09-16T10:00:00.000Z',
  },
];

describe('ledger item selectors', () => {
  it('keeps one canonical transfer in recent transactions', () => {
    const items = recentTransactions(
      [
        ...transferPair,
        { id: 'expense', type: 'expense', amount: -100, date: '2026-09-17', createdAt: 2 },
      ],
      5,
    );

    expect(items.map((item) => item.id)).toEqual(['expense', 'transfer-out']);
  });

  it('combines income and transactions into one newest-first activity feed', () => {
    const items = activityItems(transferPair, [
      {
        id: 'income',
        sender: 'Bhai',
        totalAmount: 2000,
        receivedAt: '2026-09-17',
        createdAt: '2026-09-17T08:00:00.000Z',
      },
    ]);

    expect(items.map((item) => item.id)).toEqual(['remittance-income', 'transfer-out']);
    expect(items[0]).toMatchObject({ type: 'income', description: 'Money from Bhai' });
  });
});

it('shows only active fund activity and the active portion of split income', () => {
  const funds = [{ id: 'active' }, { id: 'archived', archived: true }];
  const transactions = [
    { id: 'a', type: 'expense', fundId: 'active', date: '2026-11-01', amount: 10 },
    { id: 'b', type: 'expense', fundId: 'archived', date: '2026-11-01', amount: 20 },
    {
      id: 't',
      type: 'transfer',
      fundId: 'active',
      sourceFundId: 'active',
      destinationFundId: 'archived',
      date: '2026-11-01',
      amount: -5,
    },
  ];
  const income = [{ id: 'r', sender: 'Dad', receivedAt: '2026-11-01', totalAmount: 100 }];
  const allocations = [
    { remittanceId: 'r', fundId: 'active', amount: 40 },
    { remittanceId: 'r', fundId: 'archived', amount: 60 },
  ];
  const items = activeFundActivity(transactions, income, allocations, funds);
  expect(items.map((item) => item.id).sort()).toEqual(['a', 'remittance-r']);
  expect(activeMonthlyTotals('2026-11', transactions, income, allocations, funds)).toEqual({
    received: 40,
    spent: 10,
  });
  expect(items.find((item) => item.type === 'income')).toMatchObject({
    amount: 40,
    originalAmount: 100,
  });
  expect(
    activeFundActivity(
      transactions,
      income,
      allocations,
      funds.map((fund) => ({ ...fund, archived: true })),
    ),
  ).toEqual([]);
});
