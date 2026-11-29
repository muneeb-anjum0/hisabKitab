import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../contexts/data';
import { fundTotals, sortFunds } from '../lib/calculations';
import { money } from '../lib/currency';
import { Modal, Field, Button, ComicSelect } from '../components/comic/Comic';
import { useAuth } from '../contexts/auth';
import FundManagement from '../components/common/FundManagement';
import FundIconBadge from '../components/common/FundIconBadge';

export default function Funds() {
  const data = useData();
  const { user } = useAuth();
  const [creating, setCreating] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const activeFunds = sortFunds(data.funds.filter((fund) => !fund.archived));
  const archivedFunds = sortFunds(data.funds.filter((fund) => fund.archived));
  const renderFund = (fund, index) => {
    const totals = fundTotals(fund.id, data.allocations, data.transactions);
    const goalPercent =
      Number(fund.goalAmount) > 0
        ? Math.min(100, Math.round((Math.max(0, totals.remaining) / fund.goalAmount) * 100))
        : 0;
    const owner = data.memberships.some(
      (item) => item.fundId === fund.id && item.userId === user.uid && item.role === 'owner',
    );
    return (
      <article
        className={`fund-strip fund-clean-card ${fund.accent} ${fund.archived ? 'archived' : ''}`}
        key={fund.id}
      >
        <Link className="fund-strip-link" to={`/funds/${fund.id}`}>
          <div className="fund-clean-title">
            <FundIconBadge name={fund.name} />
            <div>
              {fund.archived && <small>ARCHIVED</small>}
              <h2>{fund.name}</h2>
              <span>
                {fund.type === 'shared' ? 'SHARED FUND' : 'YOUR FUND'} · #
                {String(index + 1).padStart(2, '0')}
              </span>
            </div>
          </div>
          <div className="fund-clean-balance">
            <small>AVAILABLE</small>
            <strong>{money(totals.remaining)}</strong>
          </div>
          {Number(fund.goalAmount) > 0 && (
            <div className="fund-clean-goal">
              <span>
                GOAL · {money(Math.max(0, totals.remaining))} / {money(fund.goalAmount)}
              </span>
              <b>{goalPercent}%</b>
              <i aria-hidden="true">
                <span style={{ width: `${goalPercent}%` }} />
              </i>
            </div>
          )}
        </Link>
        {fund.archived && owner && (
          <button
            className="restore-fund-inline"
            type="button"
            onClick={() =>
              data
                .updateFund(fund.id, { archived: false })
                .catch((error) => data.setToast({ type: 'error', message: error.message }))
            }
          >
            RESTORE
          </button>
        )}
        <FundManagement fund={fund} owner={owner} />
      </article>
    );
  };
  return (
    <>
      <div className="page-title funds-title">
        <span className="kicker">EVERY RUPEE HAS A JOB</span>
        <h1>FUNDS</h1>
        <p>Every place your money has a job.</p>
        <Button onClick={() => setCreating(true)}>+ NEW FUND</Button>
      </div>
      <section className="fund-list">
        {activeFunds.map(renderFund)}
        {!activeFunds.length && (
          <div className="funds-empty-state">
            <strong>NO ACTIVE FUNDS</strong>
            <p>
              Create a new fund above
              {archivedFunds.length ? ', or open the archive below' : ''}.
            </p>
          </div>
        )}
      </section>
      {archivedFunds.length > 0 && (
        <section className="archived-funds">
          <button
            className="archive-toggle"
            aria-expanded={showArchived}
            onClick={() => setShowArchived(!showArchived)}
          >
            <span>ARCHIVED FUNDS</span>
            <small>{archivedFunds.length}</small>
            <b>{showArchived ? 'HIDE −' : 'SHOW +'}</b>
          </button>
          <div
            className={`archive-drawer ${showArchived ? 'open' : ''}`}
            inert={!showArchived ? '' : undefined}
          >
            <div className="archived-funds-body">
              <p>These funds are out of the way. Open one to see its history or restore it.</p>
              <div className="fund-list">{archivedFunds.map(renderFund)}</div>
            </div>
          </div>
        </section>
      )}
      {creating && (
        <NewFund
          onClose={() => setCreating(false)}
          onSave={async (values) => {
            await data.createFund(values);
            setCreating(false);
          }}
        />
      )}
    </>
  );
}

function NewFund({ onClose, onSave }) {
  const [values, setValues] = useState({
    name: '',
    type: 'personal',
    accent: 'blue',
    monthlyBudget: 0,
    goalAmount: 0,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    if (!values.name.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await onSave({ ...values, name: values.name.trim() });
    } catch (saveError) {
      setError(saveError.message);
      setBusy(false);
    }
  };
  return (
    <Modal title="CREATE FUND" onClose={onClose} tone="fund">
      <form onSubmit={submit}>
        <Field label="FUND NAME">
          <input
            required
            maxLength="35"
            value={values.name}
            onChange={(event) => setValues({ ...values, name: event.target.value })}
            placeholder="Personal, House…"
          />
        </Field>
        <details className="form-advanced">
          <summary>
            MORE OPTIONS <small>Limits, goals &amp; color</small>
          </summary>
          <div>
            <Field label="MONTHLY SPENDING LIMIT (RS., OPTIONAL)">
              <input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                value={values.monthlyBudget}
                onChange={(event) =>
                  setValues({
                    ...values,
                    monthlyBudget: Number(event.target.value) || 0,
                  })
                }
              />
            </Field>
            <Field label="SAVINGS GOAL (RS., OPTIONAL)">
              <input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                value={values.goalAmount}
                onChange={(event) =>
                  setValues({
                    ...values,
                    goalAmount: Number(event.target.value) || 0,
                  })
                }
              />
            </Field>
            <ComicSelect
              label="TYPE"
              value={values.type}
              onChange={(type) => setValues({ ...values, type })}
              options={[
                ['personal', 'Personal'],
                ['shared', 'Shared'],
              ]}
            />
            <fieldset className="swatches">
              <legend>ACCENT</legend>
              {['blue', 'red', 'green', 'purple', 'yellow'].map((accent) => (
                <button
                  type="button"
                  aria-label={accent}
                  className={`${accent} ${values.accent === accent ? 'active' : ''}`}
                  onClick={() => setValues({ ...values, accent })}
                  key={accent}
                />
              ))}
            </fieldset>
          </div>
        </details>
        {error && <p className="form-error">{error}</p>}
        <Button disabled={busy || !values.name.trim()}>{busy ? 'CREATING…' : 'CREATE FUND'}</Button>
      </form>
    </Modal>
  );
}
