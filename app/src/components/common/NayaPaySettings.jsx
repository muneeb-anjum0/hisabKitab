import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../contexts/auth';
import { useData } from '../../contexts/data';
import { Button, ComicSelect, Field, Modal } from '../comic/Comic';
import { NayaPayImport } from '../../lib/nayapayImport';
import { normalizeBankRule } from '../../lib/bankRules';
import BankNotificationDiscoveries from './BankNotificationDiscoveries';

export default function NayaPaySettings() {
  const { user } = useAuth();
  const data = useData();
  const { bankName } = useParams();
  const navigate = useNavigate();
  const native = window.Capacitor?.isNativePlatform?.() === true;
  const [status, setStatus] = useState(null);
  const [rules, setRules] = useState([]);
  const [fundId, setFundId] = useState('');
  const [dialog, setDialog] = useState(null);
  const [editIndex, setEditIndex] = useState(null);
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const funds = useMemo(
    () =>
      data.funds.filter(
        (fund) =>
          !fund.archived &&
          data.memberships.some(
            (member) =>
              member.userId === user.uid &&
              member.fundId === fund.id &&
              ['owner', 'editor'].includes(member.role),
          ),
      ),
    [data.funds, data.memberships, user.uid],
  );

  useEffect(() => {
    if (!native) return undefined;
    let active = true;
    const load = async () => {
      try {
        await NayaPayImport.installDefaults({ owner: user.uid });
        const result = await NayaPayImport.status({ owner: user.uid });
        if (!active) return;
        setStatus(result);
        setRules((result.rules || []).map(normalizeBankRule));
        setFundId(result.fundId || '');
      } catch (failure) {
        if (active) setError(failure.message);
      }
    };
    void load();
    document.addEventListener('visibilitychange', load);
    window.addEventListener('focus', load);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('focus', load);
    };
  }, [native, user.uid]);

  const bank = rules.find((rule) => rule.app === bankName);
  const enabled = status?.enabled && status.owner === user.uid;
  const persist = async (next) => {
    await NayaPayImport.saveRules({ rules: next });
    setRules(next);
    window.dispatchEvent(new Event('hk-bank-rules-changed'));
  };
  const run = async (action) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(failure.message || 'Could not save changes.');
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    if (!busy) {
      setDialog(null);
      setEditIndex(null);
      setTitle('');
      setMessage('');
      setName('');
    }
  };
  const saveDialog = (event) => {
    event.preventDefault();
    void run(async () => {
      if (dialog === 'bank') {
        const app = name.trim();
        if (rules.some((rule) => rule.app.toLowerCase() === app.toLowerCase()))
          throw new Error('This bank is already added.');
        if (rules.length >= 30) throw new Error('You can add up to 30 banking apps.');
        await persist([...rules, { app, expense: [], income: [] }]);
        navigate('/profile/bank-notifications/' + encodeURIComponent(app));
      } else {
        const pattern = { title: title.trim(), message: message.trim() };
        await persist(
          rules.map((rule) =>
            rule.app === bankName
              ? {
                  ...rule,
                  [dialog]:
                    editIndex === null
                      ? [...rule[dialog], pattern]
                      : rule[dialog].map((entry, index) => (index === editIndex ? pattern : entry)),
                }
              : rule,
          ),
        );
      }
      setDialog(null);
      setEditIndex(null);
      setTitle('');
      setMessage('');
      setName('');
    });
  };
  if (!native) return <p>Bank notifications are available in the Android app.</p>;
  return (
    <div className="bank-settings">
      {!status && !error && <p>Loading bank settings…</p>}
      {bankName ? (
        bank ? (
          <>
            {['expense', 'income'].map((type) => (
              <section className="bank-pattern-section" key={type}>
                <h2>{type === 'expense' ? 'Money Spent' : 'Money Received'}</h2>
                {bank[type].length > 0 && (
                  <ul className="bank-pattern-list">
                    {bank[type].map((pattern, index) => (
                      <li key={index}>
                        <button
                          type="button"
                          className="bank-pattern-preview"
                          disabled={busy}
                          aria-label={`View and edit ${pattern.title || pattern.message}`}
                          onClick={() => {
                            setError('');
                            setEditIndex(index);
                            setTitle(pattern.title);
                            setMessage(pattern.message);
                            setDialog(type);
                          }}
                        >
                          <strong>{pattern.title || pattern.message}</strong>
                          <span>
                            {pattern.title && pattern.message ? pattern.message : '\u00a0'}
                          </span>
                        </button>
                        <div className="bank-pattern-actions">
                          <button
                            type="button"
                            className="bank-pattern-edit"
                            disabled={busy}
                            onClick={() => {
                              setError('');
                              setEditIndex(index);
                              setTitle(pattern.title);
                              setMessage(pattern.message);
                              setDialog(type);
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="bank-pattern-remove"
                            disabled={busy}
                            aria-label={`Remove ${pattern.title || pattern.message}`}
                            onClick={() =>
                              void run(() =>
                                persist(
                                  rules.map((rule) =>
                                    rule.app === bankName
                                      ? {
                                          ...rule,
                                          [type]: rule[type].filter(
                                            (_, position) => position !== index,
                                          ),
                                        }
                                      : rule,
                                  ),
                                ),
                              )
                            }
                          >
                            ×
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <Button
                  variant="paper"
                  className="bank-small-button"
                  disabled={busy}
                  onClick={() => {
                    setError('');
                    setEditIndex(null);
                    setTitle('');
                    setMessage('');
                    setDialog(type);
                  }}
                >
                  + Add
                </Button>
              </section>
            ))}
            <BankNotificationDiscoveries
              owner={user.uid}
              bankName={bank.app}
              onRulesChanged={async () => {
                const result = await NayaPayImport.status({ owner: user.uid });
                setRules((result.rules || []).map(normalizeBankRule));
              }}
            />
            <Button
              variant="paper"
              className="bank-small-button bank-delete-button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await persist(rules.filter((rule) => rule.app !== bankName));
                  navigate('/profile/bank-notifications');
                })
              }
            >
              Remove bank
            </Button>
          </>
        ) : (
          status && <p>This bank is no longer in your list.</p>
        )
      ) : (
        <>
          <BankNotificationDiscoveries owner={user.uid} onRulesChanged={async () => {}} />
          <nav className="bank-name-list" aria-label="Banking apps">
            {rules.map((rule) => (
              <Link
                key={rule.app}
                to={'/profile/bank-notifications/' + encodeURIComponent(rule.app)}
              >
                <span>{rule.app}</span>
                <span className="bank-entry-arrow" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    width="24"
                    height="24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="M4 12h16m-6-6 6 6-6 6" />
                  </svg>
                </span>
              </Link>
            ))}
          </nav>
          <Button
            variant="paper"
            className="bank-small-button"
            disabled={!status || busy}
            onClick={() => {
              setError('');
              setDialog('bank');
            }}
          >
            + Add bank
          </Button>
          <div className="bank-capture-settings">
            <ComicSelect
              label="Save reviewed entries to"
              disabled={busy}
              value={fundId}
              onChange={(nextFund) => {
                if (busy) return;
                void run(async () => {
                  await NayaPayImport.saveFund({ owner: user.uid, fundId: nextFund });
                  setFundId(nextFund);
                  setStatus(await NayaPayImport.status({ owner: user.uid }));
                });
              }}
              placeholder="Pick a fund"
              options={funds.map((fund) => [fund.id, fund.name])}
            />
            {!funds.length && <p>Create or restore a fund first.</p>}
            <div className="bank-settings-actions">
              {!enabled && (
                <Button
                  className="bank-small-button"
                  disabled={
                    !status || busy || !rules.length || !funds.some((fund) => fund.id === fundId)
                  }
                  onClick={() =>
                    void run(async () => {
                      await NayaPayImport.configure({ owner: user.uid, fundId, rules });
                      const result = await NayaPayImport.status({ owner: user.uid });
                      setStatus(result);
                      if (!result.access) await NayaPayImport.openAccess();
                    })
                  }
                >
                  Enable
                </Button>
              )}
              {enabled && !status.access && (
                <Button
                  variant="paper"
                  className="bank-small-button"
                  disabled={busy}
                  onClick={() => void run(() => NayaPayImport.openAccess())}
                >
                  Allow notification access
                </Button>
              )}
              {enabled && (
                <Button
                  variant="paper"
                  className="bank-small-button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await NayaPayImport.disable();
                      setStatus(await NayaPayImport.status({ owner: user.uid }));
                    })
                  }
                >
                  Turn off
                </Button>
              )}
            </div>
            <p className="bank-help">
              {enabled
                ? status.access
                  ? 'Bank notifications are currently enabled. Entries wait for your review. Press Turn off to disable capture.'
                  : 'Notification access is off. Allow access to capture entries, or press Turn off to disable capture.'
                : 'Bank notifications are off. Choose a fund and press Enable to capture future notifications.'}
            </p>
          </div>
        </>
      )}
      {error && !dialog && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {dialog && (
        <Modal
          title={
            dialog === 'bank'
              ? 'Add bank'
              : dialog === 'expense'
                ? `${editIndex === null ? 'Add' : 'Edit'} Money Spent`
                : `${editIndex === null ? 'Add' : 'Edit'} Money Received`
          }
          onClose={close}
        >
          <form onSubmit={saveDialog}>
            {dialog === 'bank' ? (
              <Field label="App name as shown on your phone">
                <input
                  value={name}
                  maxLength={80}
                  onChange={(event) => setName(event.target.value)}
                />
              </Field>
            ) : (
              <>
                <Field label="Notification title">
                  <input
                    value={title}
                    maxLength={300}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                </Field>
                <Field label="Notification message">
                  <textarea
                    value={message}
                    maxLength={2000}
                    rows={3}
                    onChange={(event) => setMessage(event.target.value)}
                  />
                </Field>
                <p className="bank-help">
                  Two different matching words from this title and message are enough, even if their
                  order changes. A saved single-word keyword matches that whole word.
                </p>
              </>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="bank-settings-actions">
              <Button
                className="bank-small-button"
                type="submit"
                disabled={
                  busy ||
                  (dialog === 'bank'
                    ? !name.trim()
                    : title.trim().length < 2 && message.trim().length < 2)
                }
              >
                Save
              </Button>
              <Button
                className="bank-small-button"
                variant="paper"
                type="button"
                disabled={busy}
                onClick={close}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
