import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, ComicSelect, Field, Modal } from '../comic/Comic';
import { NayaPayImport } from '../../lib/nayapayImport';

export default function BankNotificationDiscoveries({ owner, bankName, onRulesChanged }) {
  const [entries, setEntries] = useState([]);
  const [selected, setSelected] = useState(null);
  const [type, setType] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const load = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const result = await NayaPayImport.discoveries({ owner });
        if (active) setEntries(result.entries);
      } catch (failure) {
        if (active) setError(failure.message || 'Could not read new notifications.');
      }
    };
    void load();
    const timer = setInterval(load, 15000);
    document.addEventListener('visibilitychange', load);
    window.addEventListener('hk-bank-rules-changed', load);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('hk-bank-rules-changed', load);
    };
  }, [owner]);
  const items = bankName
    ? entries.filter((entry) => entry.bank.toLowerCase() === bankName.toLowerCase())
    : entries;
  const resolve = async (entry, keep) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await NayaPayImport.reviewDiscovery({
        owner,
        id: entry.id,
        keep,
        type,
        title: title.trim(),
        message: message.trim(),
      });
      setEntries((current) => current.filter((item) => item.id !== entry.id));
      setSelected(null);
      await onRulesChanged();
      window.dispatchEvent(new Event('hk-bank-rules-changed'));
      window.dispatchEvent(new Event('hk-bank-review-changed'));
    } catch (failure) {
      setError(failure.message || 'Could not review the notification.');
    } finally {
      setBusy(false);
    }
  };
  if (!bankName) {
    if (!items.length) return null;
    return (
      <div className="bank-discovery-notice">
        <strong>
          {items.length} new notification {items.length === 1 ? 'format' : 'formats'}
        </strong>
        <p>Choose a bank below to review new money notifications.</p>
        {[...new Set(items.map((item) => item.bank))].map((bank) => (
          <Link key={bank} to={'/profile/bank-notifications/' + encodeURIComponent(bank)}>
            Review {bank} →
          </Link>
        ))}
      </div>
    );
  }
  if (!items.length && !error) return null;
  return (
    <section className="bank-discoveries">
      <h2>New notifications</h2>
      <p className="bank-help">
        These money notifications do not match your rules. Keep a format to use it next time, or
        ignore it.
      </p>
      {items.map((entry) => (
        <article className="bank-discovery-card" key={entry.id}>
          <strong>{entry.notificationTitle || entry.bank}</strong>
          <p>{entry.notificationText}</p>
          <div className="bank-review-actions">
            <Button
              className="bank-small-button"
              disabled={busy}
              onClick={() => {
                setSelected(entry);
                setType('');
                setTitle(entry.notificationTitle);
                setMessage(entry.notificationText);
                setError('');
              }}
            >
              Keep
            </Button>
            <Button
              className="bank-small-button"
              variant="paper"
              disabled={busy}
              onClick={() => void resolve(entry, false)}
            >
              Ignore
            </Button>
          </div>
        </article>
      ))}
      {error && !selected && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {selected && (
        <Modal
          title="Keep notification"
          onClose={() => {
            if (!busy) setSelected(null);
          }}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void resolve(selected, true);
            }}
          >
            <ComicSelect
              label="This notification means"
              value={type}
              onChange={setType}
              disabled={busy}
              placeholder="Choose entry type"
              options={[
                ['expense', 'Money Spent'],
                ['income', 'Money Received'],
              ]}
            />
            <Field label="Notification title">
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={300}
                disabled={busy}
              />
            </Field>
            <Field label="Notification message">
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                maxLength={2000}
                rows={3}
                disabled={busy}
              />
            </Field>
            <p className="bank-help">
              The rule is saved only when you keep it. If one amount is clear, this payment will
              also wait for your review.
            </p>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="bank-review-actions">
              <Button
                className="bank-small-button"
                type="submit"
                disabled={busy || !type || (!title.trim() && !message.trim())}
              >
                Keep rule
              </Button>
              <Button
                className="bank-small-button"
                variant="paper"
                type="button"
                disabled={busy}
                onClick={() => setSelected(null)}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
