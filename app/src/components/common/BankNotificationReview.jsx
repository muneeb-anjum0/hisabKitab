import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/auth';
import { useData } from '../../contexts/data';
import { Button, Modal, ComicSelect, Field } from '../comic/Comic';
import { NayaPayImport, importNayaPayEntry } from '../../lib/nayapayImport';

export default function BankNotificationReview() {
  const { user } = useAuth();
  const data = useData();
  const [entries, setEntries] = useState([]);
  const [later, setLater] = useState(false);
  const [newFormats, setNewFormats] = useState(0);
  useEffect(() => {
    if (!window.Capacitor?.isNativePlatform?.()) return undefined;
    let active = true;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const [result, discoveries] = await Promise.all([
          NayaPayImport.pending({ owner: user.uid }),
          NayaPayImport.discoveries({ owner: user.uid }),
        ]);
        if (active) {
          setEntries(result.entries);
          setNewFormats(discoveries.entries.length);
        }
      } catch {
        /* Retry when the app returns to the foreground. */
      }
    };
    void check();
    const timer = setInterval(check, 15000);
    const resume = () => {
      if (document.visibilityState === 'visible') setLater(false);
      void check();
    };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('hk-bank-review-changed', check);
    window.addEventListener('hk-bank-rules-changed', check);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('hk-bank-review-changed', check);
      window.removeEventListener('hk-bank-rules-changed', check);
    };
  }, [user.uid]);
  const entry = entries[0];
  const funds = data.funds.filter(
    (item) =>
      !item.archived &&
      data.memberships.some(
        (member) =>
          member.fundId === item.id &&
          member.userId === user.uid &&
          ['owner', 'editor'].includes(member.role),
      ),
  );
  if (!entry)
    return newFormats ? (
      <Link className="bank-review-resume" to="/profile/bank-notifications">
        Review new bank notifications <span>{newFormats}</span>
      </Link>
    ) : null;
  if (later)
    return (
      <button className="bank-review-resume" onClick={() => setLater(false)}>
        Review bank entries <span>{entries.length}</span>
      </button>
    );
  return (
    <ReviewEntry
      key={entry.id}
      entry={entry}
      count={entries.length}
      uid={user.uid}
      funds={funds}
      refresh={data.refresh}
      onDone={() => setEntries((current) => current.filter((item) => item.id !== entry.id))}
      onLater={() => setLater(true)}
    />
  );
}

export function ReviewEntry({ entry, count, uid, funds, refresh, onDone, onLater }) {
  const [name, setName] = useState('');
  const [fund, setFund] = useState(entry.fundId);
  const [type, setType] = useState(entry.type);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const act = async (keep) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (keep) {
        if (!funds.some((item) => item.id === fund))
          throw new Error('Choose an active fund in More options.');
        await importNayaPayEntry(uid, {
          ...entry,
          fundId: fund,
          type,
          description: name.trim() || `${entry.bank || 'Bank'} ${type}`,
        });
      }
      await NayaPayImport.acknowledge({ owner: uid, id: entry.id });
      onDone();
      if (keep) await refresh({ forceServer: true });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={type === 'income' ? 'Money received' : 'Money spent'}
      onClose={() => {
        if (!busy) onLater();
      }}
    >
      <div className="bank-review">
        <p className="bank-review-meta">
          {entry.bank || 'Bank'} · {count} waiting
        </p>
        <p className="bank-review-amount">Rs. {entry.amount.toLocaleString('en-PK')}</p>
        <Field
          label={type === 'income' ? 'Who sent it? (optional)' : 'What was it for? (optional)'}
        >
          <input
            disabled={busy}
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        {entry.needsTypeReview && (
          <p className="bank-help">Check Money Spent or Money Received in More options.</p>
        )}
        <details className="bank-review-options">
          <summary>
            More options <span aria-hidden="true">+</span>
          </summary>
          <div className="bank-review-options-content">
            <ComicSelect
              label="Entry type"
              value={type}
              onChange={setType}
              disabled={busy}
              options={[
                ['expense', 'Money Spent'],
                ['income', 'Money Received'],
              ]}
            />
            <ComicSelect
              label="Fund"
              value={fund}
              onChange={setFund}
              disabled={busy}
              options={funds.map((item) => [item.id, item.name])}
            />
            <div className="bank-review-original">
              <strong>{entry.notificationTitle}</strong>
              <p>{entry.notificationText}</p>
            </div>
          </div>
        </details>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="bank-review-actions">
          <Button disabled={busy} onClick={() => void act(true)}>
            {busy ? 'Please wait…' : 'Save'}
          </Button>
          <Button variant="paper" disabled={busy} onClick={() => void act(false)}>
            Ignore
          </Button>
        </div>
        <p className="bank-review-later">Close to review later. Details are optional.</p>
      </div>
    </Modal>
  );
}
