import AmountInput from './AmountInput';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/auth';
import { useData } from '../../contexts/data';
import { money } from '../../lib/currency';
import { fullOrdinalDate, localISO } from '../../lib/dates';
import { nextOccurrence } from '../../lib/recurring';
import { Button, ComicDatePicker, ComicSelect, Field, Modal } from '../comic/Comic';

export default function RecurringSettings() {
  const data = useData();
  const { user } = useAuth();
  const editableFunds = useMemo(() => {
    const ids = new Set(
      data.memberships
        .filter((item) => item.userId === user.uid && ['owner', 'editor'].includes(item.role))
        .map((item) => item.fundId),
    );
    return data.funds.filter((fund) => ids.has(fund.id) && !fund.archived);
  }, [data.funds, data.memberships, user.uid]);
  const formRef = useRef(null);
  const [remindersEnabled, setRemindersEnabled] = useState(false);
  const [notificationDenied, setNotificationDenied] = useState(false);
  const freshValues = () => ({
    type: 'expense',
    description: '',
    amount: '',
    fundId: '',
    categoryId: 'other',
    startDate: localISO(),
    reminder: true,
  });
  const [values, setValues] = useState(freshValues);
  useEffect(() => {
    const check = () =>
      import('../../lib/reminders')
        .then(({ remindersAvailable }) => remindersAvailable())
        .then(setRemindersEnabled)
        .catch(() => setRemindersEnabled(false));
    void check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);
  useEffect(() => {
    if (!remindersEnabled) return;
    void import('../../lib/reminders').then(({ syncRecurringReminders }) =>
      syncRecurringReminders(data.recurringRules || []).catch(console.warn),
    );
  }, [remindersEnabled, data.recurringRules]);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = {
        ...values,
        fundId: values.fundId || editableFunds[0]?.id,
        amount: Number(values.amount),
        day: Number(values.startDate.slice(8, 10)),
        description: values.description.trim(),
      };
      if (editing) await data.updateRecurringRule(editing, payload);
      else await data.createRecurringRule(payload);
      setEditing(null);
      setValues(freshValues());
      if (formRef.current) formRef.current.open = false;
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="recurring-settings">
      <p>
        Monthly entries are recorded when you next open the app. For shorter months, entries fall on
        the last day of the month.
      </p>
      <details className="recurring-create" ref={formRef}>
        <summary>
          + NEW RECURRING ENTRY <span>OPEN</span>
        </summary>
        <form onSubmit={submit}>
          <ComicSelect
            label="TYPE"
            value={values.type}
            onChange={(type) => setValues({ ...values, type })}
            options={[
              ['expense', 'Bill or expense'],
              ['income', 'Money received'],
            ]}
          />
          <Field label="NAME">
            <input
              required
              maxLength="80"
              value={values.description}
              onChange={(event) => setValues({ ...values, description: event.target.value })}
              placeholder="Rent, salary…"
            />
          </Field>
          <Field label="AMOUNT (RS.)">
            <AmountInput
              required
              type="number"
              min="1"
              step="1"
              inputMode="decimal"
              value={values.amount}
              onChange={(event) => setValues({ ...values, amount: event.target.value })}
            />
          </Field>
          {!editableFunds.length && (
            <p className="recurring-fund-hint">
              Create or restore a fund before adding a recurring entry.{' '}
              <Link to="/funds">OPEN FUNDS →</Link>
            </p>
          )}
          {data.fundsEnabled !== false && (
            <ComicSelect
              label="FUND"
              value={values.fundId || editableFunds[0]?.id}
              onChange={(fundId) => setValues({ ...values, fundId })}
              options={editableFunds.map((fund) => [fund.id, fund.name])}
            />
          )}
          {values.type === 'expense' && (
            <ComicSelect
              label="CATEGORY"
              value={values.categoryId}
              onChange={(categoryId) => setValues({ ...values, categoryId })}
              options={data.categories.map((category) => [category.id, category.name])}
            />
          )}
          <ComicDatePicker
            label={values.type === 'expense' ? 'EXPENSE DATE' : 'PAYMENT DATE'}
            value={values.startDate}
            onChange={(startDate) => setValues({ ...values, startDate })}
          />
          <Button
            disabled={
              busy ||
              !editableFunds.length ||
              !values.description.trim() ||
              Number(values.amount) <= 0
            }
          >
            {editing ? 'SAVE CHANGES' : 'ADD RECURRING ENTRY'}
          </Button>
        </form>
      </details>
      {!remindersEnabled && (
        <Button
          type="button"
          variant="paper"
          onClick={async () => {
            try {
              const { requestReminderPermission, syncRecurringReminders } =
                await import('../../lib/reminders');
              setNotificationDenied(false);
              await requestReminderPermission();
              await syncRecurringReminders(data.recurringRules || []);
              setRemindersEnabled(true);
              data.setToast({ type: 'success', message: 'REMINDERS ENABLED.' });
            } catch (permissionError) {
              setNotificationDenied(permissionError.code === 'notifications-denied');
              setError(permissionError.message);
            }
          }}
        >
          ENABLE DEVICE REMINDERS
        </Button>
      )}
      {notificationDenied && (
        <Button
          type="button"
          variant="paper"
          onClick={async () => {
            try {
              const { registerPlugin } = await import('@capacitor/core');
              await registerPlugin('PermissionSettings').openNotifications();
            } catch {
              setError(
                'Open Android Settings → Apps → HisabKitab → Notifications to enable notifications.',
              );
            }
          }}
        >
          OPEN NOTIFICATION SETTINGS
        </Button>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <h2 className="recurring-list-title">YOUR ENTRIES</h2>
      {!data.recurringRules?.length && <p>No recurring entries yet.</p>}
      <ul className="recurring-list">
        {(data.recurringRules || []).map((rule) => (
          <li key={rule.id}>
            <span>
              <b>{rule.description}</b> · {money(rule.amount)} · {rule.type}
              <br />
              {rule.active
                ? `Next: ${fullOrdinalDate(nextOccurrence(rule, localISO()))} · ${Math.round((new Date(`${nextOccurrence(rule, localISO())}T12:00:00`) - new Date(`${localISO()}T12:00:00`)) / 86400000)} days left`
                : 'Paused'}
            </span>
            <div className="recurring-actions">
              <button
                type="button"
                onClick={() => {
                  setEditing(rule.id);
                  setValues({
                    type: rule.type,
                    description: rule.description,
                    amount: rule.amount,
                    fundId: rule.fundId,
                    categoryId: rule.categoryId || '',
                    startDate: `${rule.startDate.slice(0, 7)}-${String(rule.day).padStart(2, '0')}`,
                    reminder: Boolean(rule.reminder),
                  });
                  const form = document.querySelector('.recurring-create');
                  if (form) {
                    form.open = true;
                    form.scrollIntoView({ behavior: 'smooth' });
                  }
                }}
              >
                EDIT
              </button>
              <button
                type="button"
                className={rule.active ? 'recurring-active' : 'recurring-paused'}
                onClick={() =>
                  data.updateRecurringRule(rule.id, {
                    active: !rule.active,
                    reminder: !rule.active,
                  })
                }
              >
                {rule.active ? 'PAUSE' : 'RESUME'}
              </button>
              <button type="button" onClick={() => setDeleting(rule)}>
                DELETE
              </button>
            </div>
          </li>
        ))}
      </ul>
      {deleting && (
        <Modal title="DELETE RECURRING ENTRY?" onClose={() => setDeleting(null)}>
          <p>
            Delete {deleting.description}? Existing transactions will remain, but future entries and
            reminders will stop.
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="confirm-actions">
            <Button variant="paper" disabled={busy} onClick={() => setDeleting(null)}>
              CANCEL
            </Button>
            <Button
              className="danger-button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await data.removeRecurringRule(deleting.id);
                  setDeleting(null);
                } catch (deleteError) {
                  setError(deleteError.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? 'DELETING…' : 'DELETE ENTRY'}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
