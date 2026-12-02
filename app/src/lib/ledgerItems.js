import { collapseTransferPairs, timestampMillis, transferFundIds } from './calculations';

const compareNewestFirst = (left, right, dateKey) =>
  String(right[dateKey] || '').localeCompare(String(left[dateKey] || '')) ||
  timestampMillis(right.createdAt) - timestampMillis(left.createdAt) ||
  String(right.id).localeCompare(String(left.id));

export function recentTransactions(transactions, count) {
  return collapseTransferPairs(transactions)
    .sort((left, right) => compareNewestFirst(left, right, 'date'))
    .slice(0, count);
}

export function activityItems(transactions, remittances) {
  const transactionItems = collapseTransferPairs(transactions).map((item) => ({
    ...item,
    activityDate: item.date,
  }));
  const remittanceItems = remittances.map((item) => ({
    ...item,
    id: `remittance-${item.id}`,
    sourceId: item.id,
    type: 'income',
    description: `Money from ${item.sender}`,
    amount: item.totalAmount,
    activityDate: item.receivedAt,
  }));

  return [...transactionItems, ...remittanceItems].sort((left, right) =>
    compareNewestFirst(left, right, 'activityDate'),
  );
}

export function activeFundActivity(
  transactions,
  remittances,
  allocations,
  funds,
  fundFilter = 'all',
) {
  const active = new Set(funds.filter((fund) => !fund.archived).map((fund) => fund.id));
  const visible = transactions.filter((item) => {
    if (item.type !== 'transfer') return active.has(item.fundId);
    const { sourceFundId, destinationFundId } = transferFundIds(item);
    return active.has(sourceFundId) && active.has(destinationFundId);
  });
  const allocatedByReceipt = new Map();
  for (const allocation of allocations) {
    if (
      !active.has(allocation.fundId) ||
      (fundFilter !== 'all' && allocation.fundId !== fundFilter)
    )
      continue;
    const previous = allocatedByReceipt.get(allocation.remittanceId) ?? 0;
    allocatedByReceipt.set(allocation.remittanceId, previous + Number(allocation.amount || 0));
  }
  const income = remittances.flatMap((item) =>
    allocatedByReceipt.has(item.id)
      ? [
          {
            ...item,
            originalAmount: Number(item.totalAmount || 0),
            totalAmount: allocatedByReceipt.get(item.id),
          },
        ]
      : [],
  );
  return activityItems(visible, income);
}

// Use the same active-fund view on Home and Activity, including split receipts.
export function activeMonthlyTotals(month, transactions, remittances, allocations, funds) {
  const active = new Set(funds.filter((fund) => !fund.archived).map((fund) => fund.id));
  const monthReceipts = new Set(
    remittances
      .filter((row) => String(row.receivedAt || '').startsWith(month))
      .map((row) => row.id),
  );
  let received = 0;
  let spent = 0;
  for (const row of allocations)
    if (active.has(row.fundId) && monthReceipts.has(row.remittanceId))
      received += Number(row.amount || 0);
  for (const row of transactions)
    if (
      row.type === 'expense' &&
      active.has(row.fundId) &&
      String(row.date || '').startsWith(month)
    )
      spent += Number(row.amount || 0);
  return { received, spent };
}
