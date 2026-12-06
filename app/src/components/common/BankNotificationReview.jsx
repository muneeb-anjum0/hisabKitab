import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/auth';
import { useData } from '../../contexts/data';
import { Button, Modal, ComicSelect } from '../comic/Comic';
import { NayaPayImport, importNayaPayEntry } from '../../lib/nayapayImport';

export default function BankNotificationReview() {
  const { user } = useAuth();
  const data = useData();
  const [entries, setEntries] = useState([]);
  const [name, setName] = useState('');
  const [fund, setFund] = useState('');
  const [type, setType] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [later, setLater] = useState(false);
  useEffect(() => {
    if (!window.Capacitor?.isNativePlatform?.()) return undefined;
    let active = true;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const result = await NayaPayImport.pending({ owner: user.uid });
        if (active) setEntries(result.entries);
      } catch {
        /* Retry when the app returns to the foreground. */
      }
    };
    void check();
    const timer = setInterval(check, 15000);
    const resume = () => {
      setLater(false);
      void check();
    };
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [user.uid]);
  const entry = entries[0];
  const reviewedType = type || entry?.type;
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
  if (!entry || later) return null;
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const fundId = fund || entry.fundId;
      if (!funds.some((item) => item.id === fundId))
        throw new Error('Choose an active fund first.');
      await importNayaPayEntry(user.uid, {
        ...entry,
        fundId,
        type: reviewedType,
        description: name.trim() || `${entry.bank || 'Bank'} ${reviewedType}`,
      });
      await NayaPayImport.acknowledge({ owner: user.uid, id: entry.id });
      setEntries((current) => current.filter((item) => item.id !== entry.id));
      setName('');
      setFund('');
      setType('');
      await data.refresh({ forceServer: true });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Review bank notification"
      onClose={() => {
        if (!busy) setLater(true);
      }}
    >
      <p>
        {entries.length} waiting for review · {entry.bank || 'NayaPay'}
      </p>
      <h2>
        {reviewedType === 'income' ? 'Money received' : 'Money spent'} · Rs.{' '}
        {entry.amount.toLocaleString('en-PK')}
      </h2>
      <p>{entry.notificationTitle}</p>
      <p className="bank-notification-text">{entry.notificationText}</p>
      {entry.needsTypeReview && (
        <p>Both lists matched this notification. Check the entry type before saving.</p>
      )}
      <ComicSelect
        label="Entry type"
        value={reviewedType}
        onChange={setType}
        disabled={busy}
        options={[
          ['expense', 'Money Spent'],
          ['income', 'Money Received'],
        ]}
      />
      <ComicSelect
        label="Fund"
        disabled={busy}
        value={fund || entry.fundId}
        onChange={setFund}
        options={funds.map((item) => [item.id, item.name])}
      />
      <label className="field">
        {reviewedType === 'income' ? 'Who sent it? (optional)' : 'What was it for? (optional)'}
        <input
          disabled={busy}
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="bank-review-actions">
        <Button disabled={busy} onClick={save}>
          {name.trim() ? 'Save entry' : 'Save without details'}
        </Button>
        <Button
          variant="paper"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await NayaPayImport.acknowledge({ owner: user.uid, id: entry.id });
              setEntries((current) => current.filter((item) => item.id !== entry.id));
              setName('');
              setFund('');
              setType('');
              setError('');
            } catch (failure) {
              setError(failure.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Ignore notification
        </Button>
        <Button variant="paper" disabled={busy} onClick={() => setLater(true)}>
          Review later
        </Button>
      </div>
    </Modal>
  );
}
