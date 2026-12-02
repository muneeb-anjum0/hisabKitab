import AmountInput from '../common/AmountInput';
import { useState } from 'react';
import { useData } from '../../contexts/data';
import { localISO } from '../../lib/dates';
import { buildMoneyLots, consumeMoneyLots, fundTotals } from '../../lib/calculations';
import { money } from '../../lib/currency';
import { Modal, Button, ComicDatePicker, ComicSelect, Field } from '../comic/Comic';

const isPositive = (value) => Number.isFinite(Number(value)) && Number(value) > 0;

export default function QuickAdd({ onClose, initial = 'menu', edit = null, editIncome = null }) {
  const data = useData();
  const [mode, setMode] = useState(edit ? 'expense' : editIncome ? 'remittance' : initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const simple = data.fundsEnabled === false;
  const book = data.funds.find((fund) => fund.id === 'main-book-' + fund.ownerId && !fund.archived);
  const funds = data.funds.filter(
    (fund) =>
      !fund.archived &&
      data.memberships.some(
        (member) => member.fundId === fund.id && ['owner', 'editor'].includes(member.role),
      ),
  );

  const submit = async (operation) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await operation();
      onClose();
    } catch (submitError) {
      setError(submitError.message || "Couldn't save that.");
      setBusy(false);
    }
  };
  if (mode === 'menu' || mode === 'transaction')
    return (
      <Modal title="WHAT HAPPENED?" onClose={onClose}>
        <div className="quick-grid">
          <button className="quick-income" onClick={() => setMode('remittance')}>
            <b>MONEY IN</b>
            <span>Record money received</span>
          </button>
          {!simple && mode === 'menu' && (
            <button className="quick-fund" onClick={() => setMode('fund')}>
              <b>NEW FUND</b>
              <span>Create a place for your money</span>
            </button>
          )}
          <button className="quick-expense" onClick={() => setMode('expense')}>
            <b>SPENT</b>
            <span>Add an expense</span>
          </button>
          {!simple && (
            <button className="quick-transfer" onClick={() => setMode('transfer')}>
              <b>TRANSFER</b>
              <span>Move money between Funds</span>
            </button>
          )}
        </div>
      </Modal>
    );

  const back = () => (edit || editIncome || initial !== 'menu' ? onClose() : setMode('menu'));
  if (mode === 'expense')
    return (
      <ExpenseForm
        {...{ data, edit, busy, error, simple }}
        funds={simple ? (book ? [book] : []) : funds}
        onBack={back}
        onSubmit={(values) =>
          submit(() =>
            edit ? data.updateTransaction(edit.id, values) : data.addTransaction(values),
          )
        }
      />
    );
  if (mode === 'remittance')
    return (
      <RemittanceForm
        {...{ data, editIncome, busy, error, simple }}
        funds={
          editIncome
            ? data.funds.filter(
                (fund) =>
                  funds.some((active) => active.id === fund.id) ||
                  data.allocations.some(
                    (allocation) =>
                      allocation.remittanceId === editIncome.id && allocation.fundId === fund.id,
                  ),
              )
            : funds
        }
        onBack={back}
        onSubmit={(values, allocations) =>
          submit(async () => {
            if (simple && book) allocations = [{ fundId: book.id, amount: values.totalAmount }];
            if (editIncome) return data.updateRemittance(editIncome.id, values, allocations);
            if (!allocations.length) {
              const existing = funds.find(
                (fund) =>
                  fund.name.trim().toLowerCase() === 'all in one fund' && fund.type === 'personal',
              );
              const fund =
                existing ||
                (
                  await data.createFund({
                    name: 'All in One Fund',
                    type: 'personal',
                    accent: 'blue',
                    goalAmount: 0,
                  })
                ).fund;
              allocations = [{ fundId: fund.id, amount: values.totalAmount }];
            }
            return data.createRemittance(values, allocations);
          })
        }
      />
    );
  if (mode === 'transfer')
    return (
      <TransferForm
        {...{ data, funds, busy, error }}
        onBack={back}
        onSubmit={(values) => submit(() => data.createTransfer(values))}
      />
    );
  return (
    <FundForm
      {...{ busy, error }}
      onBack={back}
      onSubmit={(values) => submit(() => data.createFund(values))}
    />
  );
}

function ExpenseForm({ data, funds, edit, busy, error, simple, onBack, onSubmit }) {
  const [values, setValues] = useState({
    amount: edit?.amount || '',
    fundId: edit?.fundId || (funds.length === 1 ? funds[0].id : ''),
    description: edit?.description || '',
    categoryId: edit?.categoryId || data.categories[0]?.id || '',
    date: edit?.date || localISO(),
    note: edit?.note || '',
    type: 'expense',
    preferredLotId: edit?.preferredLotId || 'auto',
  });
  const otherTransactions = edit
    ? data.transactions.filter((item) => item.id !== edit.id)
    : data.transactions;
  const lots = values.fundId
    ? buildMoneyLots(values.fundId, data.allocations, data.remittances, otherTransactions)
    : [];
  const consumption = consumeMoneyLots(
    lots,
    values.amount,
    values.preferredLotId === 'auto' ? null : values.preferredLotId,
  );
  const valid =
    isPositive(values.amount) &&
    values.fundId &&
    values.description.trim() &&
    values.date &&
    (simple || consumption.uncovered < 0.005);
  const save = (event) => {
    event.preventDefault();
    if (!valid || busy) return;
    onSubmit({
      ...values,
      preferredLotId: values.preferredLotId === 'auto' ? null : values.preferredLotId,
      lotUsages: simple ? [] : consumption.usages,
      amount: Number(values.amount),
      description: values.description.trim(),
      note: values.note.trim(),
    });
  };
  return (
    <Modal title={edit ? 'EDIT EXPENSE' : 'ADD EXPENSE'} onClose={onBack} tone="expense">
      {!funds.length ? (
        <NoFunds onCreate={() => onBack()} />
      ) : (
        <form onSubmit={save}>
          <Field label="AMOUNT (PKR)">
            <AmountInput
              inputMode="decimal"
              type="number"
              min="1"
              step="1"
              required
              value={values.amount}
              onChange={(e) => setValues({ ...values, amount: e.target.value })}
              placeholder="0"
              className="amount-input"
            />
          </Field>
          <div className="form-pair">
            {!simple && (
              <ComicSelect
                label="FUND"
                placeholder="Pick a fund"
                value={values.fundId}
                onChange={(fundId) => setValues({ ...values, fundId })}
                options={funds.map((fund) => [fund.id, fund.name])}
              />
            )}
            <ComicDatePicker
              label="DATE"
              value={values.date}
              onChange={(date) => setValues({ ...values, date })}
            />
          </div>
          <Field label="WHAT WAS IT?">
            <input
              required
              maxLength="80"
              value={values.description}
              onChange={(e) => setValues({ ...values, description: e.target.value })}
              placeholder="Groceries, fuel, chai…"
            />
          </Field>
          <ComicSelect
            label="CATEGORY"
            value={values.categoryId}
            onChange={(categoryId) => setValues({ ...values, categoryId })}
            options={data.categories.map((category) => [
              category.id,
              `${category.symbol} ${category.name}`,
            ])}
          />
          <details
            className="form-advanced"
            defaultOpen={Boolean(edit?.note || edit?.preferredLotId)}
          >
            <summary>
              MORE OPTIONS <small>{simple ? 'Note' : 'Money lot & note'}</small>
            </summary>
            <div>
              {!simple && (
                <ComicSelect
                  label="USE MONEY FROM"
                  value={values.preferredLotId}
                  onChange={(preferredLotId) => setValues({ ...values, preferredLotId })}
                  options={[
                    ['auto', 'Auto · oldest available first'],
                    ...lots
                      .filter((lot) => lot.remaining > 0)
                      .map((lot) => [
                        lot.id,
                        `Lot #${String(lot.number).padStart(2, '0')} · ${lot.source} · ${money(lot.remaining)} left`,
                      ]),
                  ]}
                />
              )}
              <Field label="NOTE — OPTIONAL">
                <textarea
                  maxLength="300"
                  value={values.note}
                  onChange={(e) => setValues({ ...values, note: e.target.value })}
                  rows="2"
                />
              </Field>
            </div>
          </details>
          {!simple && consumption.uncovered > 0 && (
            <p className="form-error">This Fund is short by {money(consumption.uncovered)}.</p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <Button disabled={busy || !valid}>
            {busy ? 'SAVING…' : edit ? 'SAVE CHANGES' : 'ADD EXPENSE'}
          </Button>
        </form>
      )}
    </Modal>
  );
}

function RemittanceForm({ data, funds, editIncome, busy, error, simple, onBack, onSubmit }) {
  const existingAllocations = editIncome
    ? data.allocations.filter((item) => item.remittanceId === editIncome.id)
    : [];
  const [values, setValues] = useState({
    sender: editIncome?.sender || '',
    totalAmount: editIncome?.totalAmount || '',
    receivedAt: editIncome?.receivedAt || localISO(),
    note: editIncome?.note || '',
  });
  const [allocationValues, setAllocationValues] = useState(() =>
    Object.fromEntries(existingAllocations.map((item) => [item.fundId, item.amount])),
  );
  const [split, setSplit] = useState(existingAllocations.length > 1);
  const [purpose, setPurpose] = useState(
    existingAllocations[0]?.fundId || (funds.length === 1 ? funds[0].id : ''),
  );
  const allocated = simple
    ? Number(values.totalAmount) || 0
    : split
      ? Object.values(allocationValues).reduce((total, value) => total + (Number(value) || 0), 0)
      : purpose || !editIncome
        ? Number(values.totalAmount) || 0
        : 0;
  const remaining = (Number(values.totalAmount) || 0) - allocated;
  const valid =
    isPositive(values.totalAmount) &&
    values.sender.trim() &&
    values.receivedAt &&
    Math.abs(remaining) < 0.005;
  const save = (event) => {
    event.preventDefault();
    if (!valid || busy) return;
    const allocations = split
      ? funds.map((fund) => ({
          fundId: fund.id,
          amount: Number(allocationValues[fund.id]) || 0,
        }))
      : purpose
        ? [{ fundId: purpose, amount: Number(values.totalAmount) }]
        : [];
    onSubmit(
      {
        ...values,
        totalAmount: Number(values.totalAmount),
        sender: values.sender.trim(),
        note: values.note.trim(),
      },
      allocations,
    );
  };
  return (
    <Modal
      title={editIncome ? 'EDIT MONEY RECEIVED' : 'ADD MONEY'}
      onClose={onBack}
      wide
      tone="income"
    >
      <form onSubmit={save}>
        {editIncome && !simple && (
          <p className="income-edit-notice">
            You are editing the full receipt of {money(editIncome.totalAmount)} and all its fund
            allocations, including any archived funds.
          </p>
        )}
        <div className={simple ? undefined : 'remit-layout'}>
          <div>
            <Field label="FROM">
              <input
                required
                maxLength="80"
                value={values.sender}
                onChange={(e) => setValues({ ...values, sender: e.target.value })}
                placeholder="Dad"
              />
            </Field>
            <Field label="AMOUNT (PKR)">
              <AmountInput
                required
                type="number"
                min="1"
                step="1"
                inputMode="decimal"
                className="amount-input"
                value={values.totalAmount}
                onChange={(e) => setValues({ ...values, totalAmount: e.target.value })}
              />
            </Field>
            <ComicDatePicker
              label="DATE"
              value={values.receivedAt}
              onChange={(receivedAt) => setValues({ ...values, receivedAt })}
            />
            <details className="form-advanced" defaultOpen={Boolean(editIncome?.note)}>
              <summary>
                ADD A NOTE <small>Optional</small>
              </summary>
              <div>
                <Field label="NOTE">
                  <textarea
                    maxLength="300"
                    rows="2"
                    value={values.note}
                    onChange={(e) => setValues({ ...values, note: e.target.value })}
                  />
                </Field>
              </div>
            </details>
          </div>
          {!simple && (
            <div className={funds.length ? 'split-box' : 'automatic-fund-note'}>
              {funds.length > 0 && <h3>GIVE IT A JOB</h3>}
              {funds.length ? (
                <>
                  <ComicSelect
                    label="PURPOSE"
                    value={purpose}
                    disabled={split}
                    onChange={setPurpose}
                    options={[
                      ['', 'All in One Fund (automatic)'],
                      ...funds.map((fund) => [
                        fund.id,
                        `${fund.name}${fund.archived ? ' (archived)' : ''}`,
                      ]),
                    ]}
                  />
                  {!editIncome && (
                    <p className="automatic-fund-hint">
                      Choose All in One Fund for automatic allocation, or pick a fund below.
                    </p>
                  )}
                  <button type="button" className="split-toggle" onClick={() => setSplit(!split)}>
                    {split ? '← USE ONE FUND' : '+ SPLIT ACROSS FUNDS'}
                  </button>
                  {split &&
                    funds.map((fund) => (
                      <Field key={fund.id} label={fund.name}>
                        <AmountInput
                          type="number"
                          min="0"
                          step="1"
                          inputMode="decimal"
                          value={allocationValues[fund.id] || ''}
                          onChange={(e) =>
                            setAllocationValues({
                              ...allocationValues,
                              [fund.id]: e.target.value,
                            })
                          }
                          placeholder="0"
                        />
                      </Field>
                    ))}
                </>
              ) : (
                <p>Your money will go into a new All in One Fund automatically.</p>
              )}
              {funds.length > 0 && (
                <>
                  <div className={`remaining ${remaining < 0 ? 'bad' : ''}`}>
                    <span>ALLOCATED</span>
                    <strong>{money(allocated)}</strong>
                  </div>
                  <div className={`remaining ${remaining < 0 ? 'bad' : ''}`}>
                    <span>UNALLOCATED</span>
                    <strong>{money(remaining)}</strong>
                  </div>
                  <small>Allocate the complete amount before saving.</small>
                </>
              )}
            </div>
          )}
        </div>
        {remaining < 0 && (
          <p className="form-error">Your split is {money(-remaining)} over the amount received.</p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <Button className="remittance-submit" disabled={busy || !valid}>
          {busy ? 'SAVING…' : editIncome ? 'SAVE CHANGES' : 'SAVE MONEY'}
        </Button>
      </form>
    </Modal>
  );
}

function TransferForm({ data, funds, busy, error, onBack, onSubmit }) {
  const [values, setValues] = useState({
    fromId: funds[0]?.id || '',
    toId: funds[1]?.id || '',
    amount: '',
    date: localISO(),
    note: '',
  });
  const available = values.fromId
    ? fundTotals(values.fromId, data.allocations, data.transactions).remaining
    : 0;
  const lots = values.fromId
    ? buildMoneyLots(values.fromId, data.allocations, data.remittances, data.transactions)
    : [];
  const consumption = consumeMoneyLots(lots, values.amount);
  const valid =
    isPositive(values.amount) &&
    values.fromId &&
    values.toId &&
    values.fromId !== values.toId &&
    Number(values.amount) <= available &&
    consumption.uncovered === 0 &&
    values.date;
  return (
    <Modal title="TRANSFER" onClose={onBack} tone="transfer">
      {funds.length < 2 ? (
        <NoFunds message="You need at least two active Funds to make a transfer." />
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (valid && !busy)
              onSubmit({
                ...values,
                amount: Number(values.amount),
                note: values.note.trim(),
                lotUsages: consumption.usages,
                sourceFundName: funds.find((fund) => fund.id === values.fromId)?.name || '',
              });
          }}
        >
          <Field label={`AMOUNT — ${money(available)} AVAILABLE`}>
            <AmountInput
              className="amount-input"
              type="number"
              min="1"
              max={Math.max(0, available)}
              step="1"
              required
              value={values.amount}
              onChange={(e) => setValues({ ...values, amount: e.target.value })}
            />
          </Field>
          <div className="form-pair">
            <ComicSelect
              label="FROM"
              value={values.fromId}
              onChange={(fromId) => setValues({ ...values, fromId })}
              options={funds.map((fund) => [fund.id, fund.name])}
            />
            <ComicSelect
              label="TO"
              value={values.toId}
              onChange={(toId) => setValues({ ...values, toId })}
              options={funds.map((fund) => [fund.id, fund.name])}
            />
          </div>
          <ComicDatePicker
            label="DATE"
            value={values.date}
            onChange={(date) => setValues({ ...values, date })}
          />
          <details className="form-advanced">
            <summary>
              ADD A NOTE <small>Optional</small>
            </summary>
            <div>
              <Field label="NOTE">
                <input
                  maxLength="300"
                  value={values.note}
                  onChange={(e) => setValues({ ...values, note: e.target.value })}
                />
              </Field>
            </div>
          </details>
          {values.fromId === values.toId && <p className="form-error">Pick two different Funds.</p>}
          {Number(values.amount) > available && (
            <p className="form-error">That Fund only has {money(available)} available.</p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <Button disabled={busy || !valid}>{busy ? 'TRANSFERRING…' : 'TRANSFER MONEY'}</Button>
        </form>
      )}
    </Modal>
  );
}

function FundForm({ busy, error, onBack, onSubmit }) {
  const [values, setValues] = useState({
    name: '',
    type: 'personal',
    accent: 'blue',
    goalAmount: 0,
  });
  const valid = values.name.trim().length > 0;
  return (
    <Modal title="CREATE FUND" onClose={onBack} tone="fund">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (valid && !busy) onSubmit({ ...values, name: values.name.trim() });
        }}
      >
        <Field label="NAME">
          <input
            required
            maxLength="35"
            value={values.name}
            onChange={(e) => setValues({ ...values, name: e.target.value })}
            placeholder="Personal, House…"
          />
        </Field>
        <details className="form-advanced">
          <summary>
            MORE OPTIONS <small>Goal, sharing &amp; color</small>
          </summary>
          <div>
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
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <Button disabled={busy || !valid}>{busy ? 'CREATING…' : 'CREATE FUND'}</Button>
      </form>
    </Modal>
  );
}

function NoFunds({ message = 'Create your first Fund before recording an expense.' }) {
  return (
    <div className="empty">
      <h3>NO FUNDS YET.</h3>
      <p>{message}</p>
    </div>
  );
}
