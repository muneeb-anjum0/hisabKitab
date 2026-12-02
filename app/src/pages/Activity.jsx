import { useDeferredValue, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../contexts/data';
import { useAuth } from '../contexts/auth';
import QuickAdd from '../components/forms/QuickAdd';
import CompactTransactionRow, {
  TransactionDetails,
} from '../components/common/CompactTransactionRow';
import { Button, ComicSelect, Empty, Modal } from '../components/comic/Comic';
import { monthKey } from '../lib/dates';
import { money } from '../lib/currency';
import {
  ledgerMonths,
  moneyLotSummary,
  moneyLotUsageLabel,
  transferFundIds,
} from '../lib/calculations';
import { activeFundActivity } from '../lib/ledgerItems';

export default function Activity() {
  const data = useData();
  const { user } = useAuth();
  const editableFundIds = useMemo(
    () =>
      new Set(
        data.memberships
          .filter(
            (member) => member.userId === user.uid && ['owner', 'editor'].includes(member.role),
          )
          .map((member) => member.fundId),
      ),
    [data.memberships, user.uid],
  );
  const [filters, setFilters] = useState({
    search: '',
    fund: 'all',
    category: 'all',
    type: 'all',
  });
  const [chosenMonth, setChosenMonth] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [editingIncome, setEditingIncome] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deletingIncome, setDeletingIncome] = useState(null);
  const [selectedEntry, setSelectedEntry] = useState(null);
  const deferredSearch = useDeferredValue(filters.search);
  const { fund: fundFilter, category: categoryFilter, type: typeFilter } = filters;
  const recordedMonths = useMemo(
    () => ledgerMonths(data.transactions, data.remittances),
    [data.transactions, data.remittances],
  );
  const selectedMonth = chosenMonth || monthKey();
  const monthOptions = useMemo(
    () =>
      [...new Set([...recordedMonths, monthKey(), selectedMonth])]
        .sort()
        .reverse()
        .map((value) => [
          value,
          new Date(`${value}-15T12:00:00`).toLocaleDateString('en-PK', {
            month: 'long',
            year: 'numeric',
          }),
        ]),
    [recordedMonths, selectedMonth],
  );
  const lotsByFund = useMemo(
    () =>
      new Map(
        data.funds.map((fund) => [
          fund.id,
          moneyLotSummary(fund.id, data.allocations, data.remittances, data.transactions).lots,
        ]),
      ),
    [data.allocations, data.funds, data.remittances, data.transactions],
  );
  const items = useMemo(() => {
    const search = deferredSearch.toLowerCase();
    return activeFundActivity(
      data.transactions,
      data.remittances,
      data.allocations,
      data.funds,
      fundFilter,
    ).filter((item) => {
      const text = `${item.description || ''} ${item.note || ''}`.toLowerCase();
      return (
        (fundFilter === 'all' ||
          item.type === 'income' ||
          item.fundId === fundFilter ||
          (item.type === 'transfer' &&
            Object.values(transferFundIds(item)).includes(fundFilter))) &&
        (categoryFilter === 'all' || item.categoryId === categoryFilter) &&
        (typeFilter === 'all' || item.type === typeFilter) &&
        item.activityDate?.startsWith(selectedMonth) &&
        text.includes(search)
      );
    });
  }, [
    categoryFilter,
    data.transactions,
    data.remittances,
    data.allocations,
    data.funds,
    deferredSearch,
    fundFilter,
    selectedMonth,
    typeFilter,
  ]);
  const set = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  const activeCount =
    Object.entries(filters).filter(([key, value]) => value && value !== 'all' && key !== 'search')
      .length + (filters.search ? 1 : 0);

  return (
    <>
      <div className="page-title compact">
        <span className="kicker red">EVERY MOVE. NO MYSTERY.</span>
        <h1>TRANSACTIONS</h1>
        <Link className="activity-books-link" to="/summary">
          MONTHLY BOOKS →
        </Link>
      </div>
      <div className="activity-toolbar">
        <ComicSelect
          label="SHOW TRANSACTIONS FOR"
          value={selectedMonth}
          onChange={setChosenMonth}
          options={monthOptions}
        />
        <span className="activity-result-count">
          {items.length} {items.length === 1 ? 'ENTRY' : 'ENTRIES'}
        </span>
      </div>
      <section className={`activity-filters ${filtersOpen ? 'open' : ''}`}>
        <button
          className="filter-toggle"
          onClick={() => setFiltersOpen(!filtersOpen)}
          aria-expanded={filtersOpen}
        >
          <span>⌕ SEARCH & FILTER</span>
          <b>{activeCount ? `${activeCount} ACTIVE` : filtersOpen ? 'CLOSE −' : 'OPEN +'}</b>
        </button>
        <div className="filter-drawer" inert={!filtersOpen ? '' : undefined}>
          <div className="filter-bar">
            <label>
              <span>SEARCH</span>
              <input
                type="search"
                placeholder="Description or note…"
                value={filters.search}
                onChange={(event) => set('search', event.target.value)}
              />
            </label>
            {data.fundsEnabled !== false && (
              <ComicSelect
                label="FUND"
                value={filters.fund}
                onChange={(value) => set('fund', value)}
                options={[
                  ['all', 'All Funds'],
                  ...data.funds
                    .filter((fund) => !fund.archived)
                    .map((fund) => [fund.id, fund.name]),
                ]}
              />
            )}
            <ComicSelect
              label="CATEGORY"
              value={filters.category}
              onChange={(value) => set('category', value)}
              options={[
                ['all', 'All categories'],
                ...data.categories.map((category) => [category.id, category.name]),
              ]}
            />
            <ComicSelect
              label="TYPE"
              value={filters.type}
              onChange={(value) => set('type', value)}
              options={[
                ['all', 'All types'],
                ['expense', 'Expenses'],
                ['income', 'Money received'],
                ['transfer', 'Transfers'],
              ]}
            />
          </div>
        </div>
      </section>
      <section className="panel ledger-panel activity-ledger">
        {items.length ? (
          items.map((item) => {
            const paidFromLabel = moneyLotUsageLabel(item, lotsByFund.get(item.fundId) || []);
            return (
              <CompactTransactionRow
                key={item.id}
                item={item}
                funds={data.funds}
                onOpen={() => setSelectedEntry({ item, paidFromLabel })}
                onEdit={
                  item.type === 'income'
                    ? () =>
                        setEditingIncome(
                          data.remittances.find((entry) => entry.id === item.sourceId),
                        )
                    : item.type === 'expense' && editableFundIds.has(item.fundId)
                      ? () => setEditing(item)
                      : null
                }
                onDelete={
                  item.type === 'income'
                    ? () => setDeletingIncome(item)
                    : (item.type === 'expense' && editableFundIds.has(item.fundId)) ||
                        (item.type === 'transfer' &&
                          editableFundIds.has(item.fundId) &&
                          editableFundIds.has(item.counterpartyFundId))
                      ? () => setDeleting(item)
                      : null
                }
              />
            );
          })
        ) : (
          <Empty
            title={activeCount ? 'NO MATCHING TRANSACTIONS.' : 'NO ACTIVE FUND ACTIVITY.'}
            action={
              activeCount ? (
                <Button
                  variant="paper"
                  onClick={() =>
                    setFilters({ search: '', fund: 'all', category: 'all', type: 'all' })
                  }
                >
                  CLEAR FILTERS
                </Button>
              ) : null
            }
          >
            {activeCount
              ? 'Try clearing your filters or choosing another month.'
              : 'Choose another month or restore an archived fund to see its activity.'}
          </Empty>
        )}
      </section>
      {selectedEntry && (
        <TransactionDetails
          {...selectedEntry}
          funds={data.funds}
          categories={data.categories}
          onClose={() => setSelectedEntry(null)}
        />
      )}
      {editing && <QuickAdd edit={editing} onClose={() => setEditing(null)} />}
      {editingIncome && (
        <QuickAdd editIncome={editingIncome} onClose={() => setEditingIncome(null)} />
      )}
      {deleting && (
        <DeleteExpense
          item={deleting}
          onClose={() => setDeleting(null)}
          onDelete={async () => {
            if (deleting.type === 'transfer') await data.removeTransfer(deleting);
            else await data.removeTransaction(deleting.id);
            setDeleting(null);
          }}
        />
      )}
      <span hidden />
      {deletingIncome && (
        <DeleteIncome
          item={deletingIncome}
          onClose={() => setDeletingIncome(null)}
          onDelete={async () => {
            await data.removeRemittance(deletingIncome.sourceId);
            setDeletingIncome(null);
          }}
        />
      )}
      <span hidden />
    </>
  );
}

function DeleteIncome({ item, onClose, onDelete }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal title="DELETE MONEY RECEIVED?" onClose={onClose}>
      <div className="delete-preview">
        <strong>{money(item.originalAmount ?? item.amount)}</strong>
        <span>{item.description}</span>
        {item.originalAmount !== item.amount && (
          <span>Shown in this view: {money(item.amount)}</span>
        )}
      </div>
      <div className="history-warning">
        <b>THIS CHANGES THE FUND.</b>
        <p>
          This deletes the entire original receipt and all its allocations, including those in
          archived funds. Existing expenses remain in your ledger.
        </p>
      </div>
      {error && <p className="form-error">{error}</p>}
      <Confirm
        busy={busy}
        onClose={onClose}
        onDelete={async () => {
          setBusy(true);
          try {
            await onDelete();
          } catch (e) {
            setError(e.message);
            setBusy(false);
          }
        }}
        label="DELETE MONEY"
      />{' '}
    </Modal>
  );
}
function DeleteExpense({ item, onClose, onDelete }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal
      title={item.type === 'transfer' ? 'REVERSE THIS TRANSFER?' : 'DELETE THIS EXPENSE?'}
      onClose={onClose}
    >
      <div className="delete-preview">
        <strong>{money(item.amount)}</strong>
        <span>{item.description}</span>
      </div>
      {item.type === 'transfer' && (
        <div className="history-warning">
          <b>BOTH SIDES GO BACK.</b>
          <p>
            Transfer In, Transfer Out, and the transfer-created Money Lot will be removed together.
          </p>
        </div>
      )}
      {error && <p className="form-error">{error}</p>}
      <Confirm
        busy={busy}
        onClose={onClose}
        onDelete={async () => {
          setBusy(true);
          try {
            await onDelete();
          } catch (e) {
            setError(e.message);
            setBusy(false);
          }
        }}
        label={item.type === 'transfer' ? 'REVERSE TRANSFER' : 'DELETE'}
        busyLabel={item.type === 'transfer' ? 'REVERSING…' : 'DELETING…'}
      />
    </Modal>
  );
}
function Confirm({ busy, onClose, onDelete, label, busyLabel = 'DELETING…' }) {
  return (
    <div className="confirm-actions">
      <Button variant="paper" onClick={onClose} disabled={busy}>
        CANCEL
      </Button>
      <Button className="danger-button" onClick={onDelete} disabled={busy}>
        {busy ? busyLabel : label}
      </Button>
    </div>
  );
}
