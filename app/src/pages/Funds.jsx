import EraseLedgerDialog from '../components/common/EraseLedgerDialog';
import AmountInput from '../components/common/AmountInput';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../contexts/data';
import { fundTotals, sortFunds } from '../lib/calculations';
import { money } from '../lib/currency';
import { Modal, Field, Button, ComicSelect } from '../components/comic/Comic';
import { useAuth } from '../contexts/auth';
import FundManagement from '../components/common/FundManagement';
import { setFundsMode, loadFundConversionPreview } from '../services/dataService';
import { mainBookId } from '../lib/fundConversion';
import FundIconBadge from '../components/common/FundIconBadge';

export default function Funds() {
  const [eraseOpen, setEraseOpen] = useState(false);
  const [mergeArchiveChoice, setMergeArchiveChoice] = useState('keep');
  const [archiveChoice, setArchiveChoice] = useState('keep');
  const data = useData();
  const { user } = useAuth();
  const [creating, setCreating] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [preview, setPreview] = useState(null);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const enabled = data.fundsEnabled !== false;
  const changeMode = async (apply = false) => {
    setBusy(true);
    setError('');
    try {
      if (enabled && !apply) {
        const { assessment } = await loadFundConversionPreview(user.uid);
        setMergeArchiveChoice('keep');
        setPreview(assessment);
      } else {
        await setFundsMode(user.uid, !enabled, preview);
        setPreview(null);
        setConfirmation('');
        await data.refresh({ forceServer: true });
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const activeFunds = sortFunds(
    data.funds.filter((fund) => !fund.archived && fund.id !== mainBookId(user.uid)),
  );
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
        <div className="funds-title-actions">
          {enabled && <Button onClick={() => setCreating(true)}>+ NEW FUND</Button>}
          <Button
            type="button"
            variant="paper"
            role="switch"
            aria-label="Funds mode"
            aria-checked={enabled}
            disabled={busy}
            onClick={() => void changeMode()}
          >
            {busy ? 'PLEASE WAIT…' : enabled ? 'FUNDS MODE · ON' : 'FUNDS MODE · OFF'}
          </Button>
        </div>
        {!enabled && (
          <p className="funds-mode-description">
            Income and expenses go straight into your Main Book.
          </p>
        )}
        {!preview && error && <p role="alert">{error}</p>}
      </div>
      {preview && (
        <Modal
          title="SWITCH TO ONE BOOK?"
          onClose={() => {
            if (!busy) {
              setPreview(null);
              setConfirmation('');
            }
          }}
        >
          <p>
            This permanently removes your active and archived funds after moving their records and
            remaining balances into Main Book. Turning Funds back on starts a new fund list.
          </p>
          <p>
            {preview.fundCount} funds · {preview.archivedCount} archived ·{' '}
            {money(preview.totalRemaining)} remaining
          </p>
          {preview.archivedCount > 0 && (
            <ArchiveChoice
              value={mergeArchiveChoice}
              onChange={setMergeArchiveChoice}
              name="merge-archive-action"
              merging
            />
          )}
          {mergeArchiveChoice === 'delete' ? (
            <>
              <p>
                Review and confirm archive deletion first. Then reopen Funds Mode to merge your
                remaining funds.
              </p>
              <Button
                type="button"
                onClick={() => {
                  setPreview(null);
                  setConfirmation('');
                  setEraseOpen(true);
                }}
              >
                REVIEW ARCHIVE DELETION
              </Button>
            </>
          ) : (
            <>
              <Field label="TYPE DELETE TO CONFIRM">
                <input
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                />
              </Field>
              {error && <p role="alert">{error}</p>}
              <Button
                disabled={busy || confirmation.trim().toLowerCase() !== 'delete'}
                onClick={() => void changeMode(true)}
              >
                MERGE FUNDS
              </Button>
            </>
          )}
        </Modal>
      )}
      {enabled && (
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
      )}
      {enabled && archivedFunds.length > 0 && (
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
              <ArchiveChoice
                value={archiveChoice}
                onChange={setArchiveChoice}
                name="archive-action"
                onReview={() => setEraseOpen(true)}
              />
              <div className="fund-list">{archivedFunds.map(renderFund)}</div>
            </div>
          </div>
        </section>
      )}
      {eraseOpen && (
        <EraseLedgerDialog
          onClose={() => {
            setEraseOpen(false);
            setArchiveChoice('keep');
          }}
        />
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

function ArchiveChoice({ value, onChange, name, merging = false, onReview }) {
  return (
    <fieldset className="archive-management">
      <legend>MANAGE ARCHIVED FUNDS</legend>
      {[
        ['keep', merging ? 'Keep archived records in Main Book' : 'Keep archived funds'],
        ['delete', 'Delete archived funds and their records'],
      ].map(([option, label]) => (
        <label key={option}>
          <input
            type="radio"
            name={name}
            checked={value === option}
            onChange={() => onChange(option)}
          />
          <span>{label}</span>
        </label>
      ))}
      {value === 'delete' && onReview && (
        <Button type="button" variant="paper" className="archive-review" onClick={onReview}>
          REVIEW DELETION
        </Button>
      )}
    </fieldset>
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
              <AmountInput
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
              <AmountInput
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
