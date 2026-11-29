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
  const income = remittances.flatMap((item) => {
    const selected = allocations.filter(
      (allocation) =>
        allocation.remittanceId === item.id &&
        active.has(allocation.fundId) &&
        (fundFilter === 'all' || allocation.fundId === fundFilter),
    );
    return selected.length
      ? [
          {
            ...item,
            totalAmount: selected.reduce(
              (total, allocation) => total + Number(allocation.amount || 0),
              0,
            ),
          },
        ]
      : [];
  });
  return activityItems(visible, income);
}
