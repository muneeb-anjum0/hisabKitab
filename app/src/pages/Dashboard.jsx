import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/auth';
import { useData } from '../contexts/data';
import { Button, Field, Modal } from '../components/comic/Comic';
import { portfolioTotals, safeToSpend } from '../lib/calculations';
import AnimatedMoney from '../components/common/AnimatedMoney';
import { monthKey } from '../lib/dates';
import { money } from '../lib/currency';
import { activeMonthlyTotals } from '../lib/ledgerItems';

export default function Dashboard({ onAction }) {
  const data = useData();
  const { user } = useAuth();
  const preferenceKey = `hk-safe-to-spend:${user.uid}`;
  const [safeEnabled, setSafeEnabled] = useState(
    () => localStorage.getItem(preferenceKey) !== 'off',
  );
  const toggleSafe = () => {
    localStorage.setItem(preferenceKey, safeEnabled ? 'off' : 'on');
    setSafeEnabled(!safeEnabled);
  };
  const [month, setMonth] = useState(monthKey);
  const [editingLimit, setEditingLimit] = useState(false);
  const funds = useMemo(() => data.funds.filter((fund) => !fund.archived), [data.funds]);
  const portfolio = useMemo(
    () => portfolioTotals(funds, data.allocations, data.transactions, data.remittances),
    [funds, data.allocations, data.transactions, data.remittances],
  );
  const currentMonth = useMemo(
    () =>
      activeMonthlyTotals(month, data.transactions, data.remittances, data.allocations, data.funds),
    [month, data.transactions, data.remittances, data.allocations, data.funds],
  );
  const available = portfolio.remaining + portfolio.unallocated;
  const limit = data.spendingLimitPercent ?? 70;
  const safeAmount = safeToSpend(currentMonth.received, currentMonth.spent, available, limit);
  const monthLabel = new Date(`${month}-15T12:00:00`).toLocaleDateString('en-PK', {
    month: 'long',
    year: 'numeric',
  });

  useEffect(() => {
    const timer = window.setInterval(() => setMonth(monthKey()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="daily-home">
      <header className="daily-home-heading">
        <span className="kicker">YOUR MONEY AT A GLANCE</span>
        <h1>THE BOOK</h1>
      </header>

      <section className="daily-balance" aria-label="Total available balance">
        <span>AVAILABLE NOW</span>
        <strong>
          <AnimatedMoney value={available} />
        </strong>
      </section>

      <div className="daily-month-label">{monthLabel.toUpperCase()} · THIS MONTH</div>
      <section className="daily-month-stats" aria-label="Monthly income and expenses">
        <div className="daily-stat daily-income">
          <span>MONEY IN</span>
          <strong>
            <AnimatedMoney value={currentMonth.received} />
          </strong>
        </div>
        <div className="daily-stat daily-spent">
          <span>SPENT</span>
          <strong>
            <AnimatedMoney value={currentMonth.spent} />
          </strong>
        </div>
      </section>

      <Button className="daily-add-transaction" onClick={() => onAction('expense')}>
        <span aria-hidden="true">＋</span> ADD TRANSACTION
      </Button>

      <section
        className={`daily-safe${safeEnabled ? '' : ' daily-safe-off'}`}
        aria-label="Safe to spend this month"
      >
        <div className="daily-safe-heading">
          <span className="daily-safe-caption">SAFE TO SPEND</span>
          <div className="daily-safe-controls">
            <button
              type="button"
              onClick={() => setEditingLimit(true)}
              aria-label="Change monthly spending limit"
            >
              {limit}% PLAN <span aria-hidden="true">✎</span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={safeEnabled}
              aria-label="Safe to Spend"
              onClick={toggleSafe}
            >
              {safeEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
        {safeEnabled && (
          <>
            <strong>
              <AnimatedMoney value={safeAmount} />
            </strong>
            <p>
              <SpendingPlanExplanation
                received={currentMonth.received}
                spent={currentMonth.spent}
                available={available}
                percent={limit}
              />
            </p>
          </>
        )}
        {!safeEnabled && <p>Safe to Spend is off.</p>}
      </section>

      {editingLimit && (
        <SpendingLimitEditor
          value={limit}
          received={currentMonth.received}
          spent={currentMonth.spent}
          available={available}
          enabled={safeEnabled}
          onClose={() => setEditingLimit(false)}
          onSave={async (percent) => {
            await data.updateSpendingLimit(percent);
            setEditingLimit(false);
          }}
        />
      )}
    </div>
  );
}

function SpendingPlanExplanation({ received, spent, available, percent }) {
  const allowance = received * (Math.min(100, Math.max(0, Number(percent) || 0)) / 100);
  if (received <= 0) return 'Add money received this month to start your plan.';
  const message =
    spent >= allowance
      ? 'You’ve used up your monthly budget.'
      : available <= 0
        ? 'You have no money available right now.'
        : available < allowance - spent
          ? 'Only your available balance is left to spend.'
          : '';
  return (
    <span className="spending-plan-breakdown">
      <span>
        <span>Your monthly budget</span>
        <b>{money(allowance)}</b>
      </span>
      <span>
        <span>You’ve already spent</span>
        <b>{money(spent)}</b>
      </span>
      {message && <span className="spending-plan-message">{message}</span>}
    </span>
  );
}

function SpendingLimitEditor({ value, received, spent, available, enabled, onClose, onSave }) {
  const [percent, setPercent] = useState(value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal title="MONTHLY SPENDING PLAN" onClose={onClose}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          setError('');
          try {
            await onSave(percent);
          } catch (saveError) {
            setError(saveError.message);
            setBusy(false);
          }
        }}
      >
        <p>
          How much of this month’s income do you want to spend? For example, 70% leaves 30% aside.
          Money left from earlier months is not included.
        </p>
        <Field label="INCOME YOU WANT TO SPEND (%)">
          <input
            type="number"
            min="1"
            max="100"
            step="1"
            inputMode="numeric"
            value={percent}
            onChange={(event) => setPercent(event.target.value)}
            required
          />
        </Field>
        <div className="spending-plan-preview" aria-live="polite" aria-atomic="true">
          <span>SAFE TO SPEND{enabled ? '' : ' · PREVIEW WHILE OFF'}</span>
          <strong>{money(safeToSpend(received, spent, available, percent))}</strong>
          <p>
            <SpendingPlanExplanation
              received={received}
              spent={spent}
              available={available}
              percent={percent}
            />
          </p>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <Button disabled={busy || Number(percent) < 1 || Number(percent) > 100}>
          {busy ? 'SAVING…' : 'SAVE PLAN'}
        </Button>
      </form>
    </Modal>
  );
}
