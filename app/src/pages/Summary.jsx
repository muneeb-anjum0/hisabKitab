import { useMemo, useState } from 'react';
import { useData } from '../contexts/data';
import { money } from '../lib/currency';
import { monthKey } from '../lib/dates';
import { Button, ComicDatePicker } from '../components/comic/Comic';
import { exportMonthlyBook } from '../lib/fileExport';
import { recapStats } from '../lib/recapStats';

const monthLabel = (month) =>
  new Date(`${month}-15T12:00:00`).toLocaleDateString('en-PK', {
    month: 'long',
    year: 'numeric',
  });

export default function Summary() {
  const data = useData();
  const [month, setMonth] = useState(monthKey());
  const exportMonth = async () => {
    const label = new Date(`${month}-15T12:00:00`).toLocaleDateString('en-PK', {
      month: 'long',
      year: 'numeric',
    });
    try {
      await exportMonthlyBook(
        `HisabKitab-${month}.xlsx`,
        {
          month,
          transactions: data.transactions,
          remittances: data.remittances,
          funds: data.funds,
          categories: data.categories,
          fundsEnabled: data.fundsEnabled !== false,
        },
        `${label} ledger`,
      );
      data.setToast({ type: 'success', message: 'MONTHLY BOOK EXPORTED.' });
    } catch (error) {
      if (error?.name !== 'AbortError')
        data.setToast({ type: 'error', message: 'EXPORT FAILED. TRY AGAIN.' });
    }
  };
  const summary = useMemo(
    () =>
      recapStats(
        month,
        data.transactions,
        data.remittances,
        data.funds,
        data.categories,
        data.fundsEnabled !== false,
      ),
    [month, data.transactions, data.remittances, data.funds, data.categories, data.fundsEnabled],
  );
  return (
    <div className="recap-page">
      <div className="page-title summary-title">
        <div>
          <span className="kicker">MONTH BY MONTH</span>
          <h1>THE RECAP</h1>
          <p>See how money moves over time.</p>
        </div>
        <div className="summary-tools">
          <ComicDatePicker label="RECAP MONTH" mode="month" value={month} onChange={setMonth} />
          <Button type="button" onClick={exportMonth}>
            ↓ EXPORT BOOK
          </Button>
        </div>
      </div>
      <CashflowChart
        key={month}
        month={month}
        trend={summary.trend}
        openingBalance={summary.openingBalance}
      />
      {(summary.byFund.length > 0 || summary.byCategory.length > 0) && (
        <section
          className="summary-columns recap-breakdowns"
          aria-label="Selected month spending breakdowns"
        >
          {summary.byFund.length > 0 && (
            <SpendingBreakdown
              title="WHERE YOU SPENT"
              items={summary.byFund}
              total={summary.selected.spent}
            />
          )}
          {summary.byCategory.length > 0 && (
            <SpendingBreakdown
              title="WHAT YOU SPENT ON"
              items={summary.byCategory}
              total={summary.selected.spent}
            />
          )}
        </section>
      )}
    </div>
  );
}

function CashflowChart({ month, trend, openingBalance }) {
  const [inspected, setInspected] = useState(null);
  const selected = trend.at(-1);
  const max = Math.max(1, ...trend.flatMap((item) => [item.received, item.spent]));
  const empty = trend.every((item) => !item.received && !item.spent);
  return (
    <section className="recap-flow" aria-label="Six-month income and spending chart">
      <header>
        <h2>MONEY IN & MONEY OUT</h2>
        <p>
          {monthLabel(month)}
          {month === monthKey() ? ' · so far' : ''}
        </p>
      </header>
      {openingBalance !== 0 && (
        <div className="recap-carry-forward">
          <span>{openingBalance < 0 ? 'Opening shortfall' : 'Carried forward'}</span>
          <strong>{money(openingBalance)}</strong>
          <small>From earlier months. Not new income.</small>
        </div>
      )}
      <div className="recap-flow-totals">
        <div>
          <span>
            <i className="recap-in-dot" />
            TOTAL MONEY IN
          </span>
          <strong>{money(selected.received)}</strong>
        </div>
        <div>
          <span>
            <i className="recap-out-dot" />
            TOTAL MONEY SPENT
          </span>
          <strong>{money(selected.spent)}</strong>
        </div>
      </div>
      {empty ? (
        <p className="recap-flow-empty">No income or spending in these six months yet.</p>
      ) : (
        <>
          <div className="recap-flow-scale">
            <span>{money(max)}</span>
            <span>Same scale for both bars</span>
          </div>
          <div className="recap-flow-plot">
            {trend.map((item) => (
              <button
                type="button"
                key={item.month}
                className={`recap-flow-month${item.month === month ? ' selected' : ''}`}
                aria-pressed={inspected === item.month}
                aria-label={`${monthLabel(item.month)}: money in ${money(item.received)}, money spent ${money(item.spent)}`}
                onClick={() => setInspected(inspected === item.month ? null : item.month)}
              >
                <span className="recap-flow-pair" aria-hidden="true">
                  <i
                    className="recap-flow-in"
                    style={{ height: `${(item.received / max) * 100}%` }}
                  />
                  <i
                    className="recap-flow-out"
                    style={{ height: `${(item.spent / max) * 100}%` }}
                  />
                </span>
                <span className="recap-flow-month-label">
                  <span>
                    {new Date(`${item.month}-15T12:00:00`).toLocaleDateString('en-PK', {
                      month: 'short',
                    })}
                  </span>
                  <small>{item.month.slice(0, 4)}</small>
                </span>
              </button>
            ))}
          </div>
          <p className="recap-flow-detail" aria-live="polite">
            {inspected ? (
              <>
                {monthLabel(inspected)} · In{' '}
                {money(trend.find((item) => item.month === inspected).received)} · Spent{' '}
                {money(trend.find((item) => item.month === inspected).spent)}
              </>
            ) : (
              'Tap a month for exact amounts. Archived entries are included.'
            )}
          </p>
        </>
      )}
    </section>
  );
}

function SpendingBreakdown({ title, items, total }) {
  return (
    <div className="panel bars">
      <h2>{title}</h2>
      {items.map((item) => (
        <div className="bar" key={item.id}>
          <span>{item.name}</span>
          <i>
            <b className="blue" style={{ width: `${(item.value / Math.max(total, 1)) * 100}%` }} />
          </i>
          <strong>
            {Math.round((item.value / Math.max(total, 1)) * 100)}%{' '}
            <small>{money(item.value)}</small>
          </strong>
        </div>
      ))}
    </div>
  );
}
