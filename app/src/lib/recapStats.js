import { monthlyBalances } from './calculations';

function shiftMonth(month, offset) {
  const [year, number] = month.split('-').map(Number);
  const date = new Date(year, number - 1 + offset, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
const amount = (value) => (Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0);

export function recapStats(
  month,
  transactions,
  remittances,
  funds,
  categories,
  fundsEnabled = true,
) {
  const trend = Array.from({ length: 6 }, (_, index) => ({
    month: shiftMonth(month, index - 5),
    received: 0,
    spent: 0,
  }));
  const months = new Map(trend.map((item) => [item.month, item]));
  const byFund = new Map();
  const byCategory = new Map();
  for (const entry of transactions) {
    if (entry.type !== 'expense') continue;
    const key = String(entry.date).slice(0, 7);
    if (months.has(key)) months.get(key).spent += amount(entry.amount);
    if (key !== month) continue;
    byFund.set(entry.fundId, (byFund.get(entry.fundId) || 0) + amount(entry.amount));
    byCategory.set(
      entry.categoryId,
      (byCategory.get(entry.categoryId) || 0) + amount(entry.amount),
    );
  }
  for (const entry of remittances) {
    const period = months.get(String(entry.receivedAt).slice(0, 7));
    if (period) period.received += amount(entry.totalAmount);
  }
  const sorted = (items) =>
    items.filter((item) => item.value > 0).sort((a, b) => b.value - a.value);
  const fundNames = new Map(funds.map((fund) => [fund.id, fund]));
  const fundRows = sorted(
    [...byFund].map(([id, value]) => ({
      id,
      value,
      name: fundNames.get(id)?.name || 'Other funds',
    })),
  );
  const known = new Map(categories.map((category) => [category.id, category.name]));
  const named = sorted(
    [...byCategory]
      .filter(([id]) => known.has(id))
      .map(([id, value]) => ({ id, name: known.get(id), value })),
  );
  const uncategorized = [...byCategory]
    .filter(([id]) => !known.has(id))
    .reduce((total, [, value]) => total + value, 0);
  const categoryRows = named.length
    ? sorted([...named, { id: 'uncategorized', name: 'Uncategorized', value: uncategorized }])
    : [];
  return {
    trend,
    ...monthlyBalances(month, transactions, remittances),
    selected: trend.at(-1),
    byFund: fundsEnabled && fundRows.length > 1 ? fundRows : [],
    byCategory: categoryRows.length > 1 ? categoryRows : [],
  };
}
