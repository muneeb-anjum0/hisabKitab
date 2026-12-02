import { fundTotals } from './calculations';

// This is a preflight only. Never use a paginated UI snapshot for destructive conversion.
export function inspectFundConversion({
  uid,
  funds,
  memberships,
  allocations,
  transactions,
  complete,
}) {
  if (!complete) throw new Error('Load the complete ledger before converting funds.');
  const fundIds = new Set(funds.map((fund) => fund.id));
  if (fundIds.size !== funds.length) throw new Error('The ledger contains duplicate funds.');
  if (funds.some((fund) => fund.ownerId !== uid))
    throw new Error('Funds owned by another person cannot be converted.');
  if (memberships.some((member) => fundIds.has(member.fundId) && member.userId !== uid))
    throw new Error('Shared funds require a separate migration before conversion.');
  if (allocations.some((item) => !fundIds.has(item.fundId)))
    throw new Error('An allocation refers to a missing fund.');
  const byId = new Map(transactions.map((item) => [item.id, item]));
  if (byId.size !== transactions.length)
    throw new Error('The ledger contains duplicate transactions.');
  for (const item of transactions) {
    if (!fundIds.has(item.fundId)) throw new Error('A transaction refers to a missing fund.');
    if (item.type === 'transfer') {
      const pair = byId.get(item.counterpartyId);
      if (
        !pair ||
        pair.counterpartyId !== item.id ||
        pair.linkId !== item.linkId ||
        pair.fundId !== item.counterpartyFundId ||
        pair.counterpartyFundId !== item.fundId ||
        Number(pair.amount) !== -Number(item.amount)
      )
        throw new Error('A transfer is incomplete; conversion cannot proceed.');
    }
  }
  const balances = funds.map((fund) => ({
    id: fund.id,
    archived: Boolean(fund.archived),
    ...fundTotals(fund.id, allocations, transactions),
  }));
  return {
    balances,
    totalRemaining: balances.reduce((total, balance) => total + balance.remaining, 0),
    fundCount: funds.length,
    archivedCount: funds.filter((fund) => fund.archived).length,
  };
}

// Build a non-destructive plan from a complete server snapshot. Applying this plan
// requires an atomic, authorized migration; this function never changes records.
export function buildFundConversionPlan(snapshot, targetFundId) {
  if (!targetFundId || snapshot.funds.some((fund) => fund.id === targetFundId))
    throw new Error('Choose a new main book identifier.');
  const assessment = inspectFundConversion(snapshot);
  const fundNames = new Map(snapshot.funds.map((fund) => [fund.id, fund.name]));
  const movedAllocations = snapshot.allocations.map((item) => ({
    ...item,
    originalFundId: item.fundId,
    originalFundName: fundNames.get(item.fundId),
    fundId: targetFundId,
  }));
  const expenses = snapshot.transactions
    .filter((item) => item.type !== 'transfer')
    .map((item) => ({
      ...item,
      originalFundId: item.fundId,
      originalFundName: fundNames.get(item.fundId),
      fundId: targetFundId,
    }));
  const transfers = snapshot.transactions.filter((item) => item.type === 'transfer');
  return {
    ...assessment,
    targetFundId,
    allocations: movedAllocations,
    expenses,
    // Internal transfers cannot remain fund transfers after consolidation. Preserve
    // both original records for an explicit historical representation instead.
    transferHistory: transfers.map((item) => ({ ...item })),
    fundIds: snapshot.funds.map((fund) => fund.id),
  };
}

export const mainBookId = (uid) => 'main-book-' + uid;
