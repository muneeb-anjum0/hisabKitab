import { useState } from 'react';
import { Button, ComicSelect, Field, Modal } from '../comic/Comic';
import { useData } from '../../contexts/data';
import { eraseLedger } from '../../services/dataService';
import { useAuth } from '../../contexts/auth';

export default function EraseLedgerDialog({ master = false, onClose }) {
  const data = useData();
  const { user } = useAuth();
  const archivedFunds = data.funds.filter((fund) => fund.archived && fund.ownerId === user.uid);
  const [selectedFundId, setSelectedFundId] = useState(archivedFunds[0]?.id || '');
  const [reviewed, setReviewed] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const phrase = master ? 'DELETE ALL' : 'DELETE';

  async function erase() {
    if (busy || confirmation !== phrase) return;
    setBusy(true);
    setError('');
    try {
      if (!navigator.onLine) throw new Error('Connect to the internet before deleting data.');
      await eraseLedger(user.uid, master, selectedFundId);
      if (master) {
        localStorage.removeItem('hk-ledger-v4:' + user.uid);
        localStorage.removeItem('hk-ledger-backup-v4:' + user.uid);
        if (window.Capacitor?.isNativePlatform?.()) {
          const { NayaPayImport } = await import('../../lib/nayapayImport');
          await NayaPayImport.disable().catch(() => {});
        }
      }
      await data.refresh({ forceServer: true });
      onClose();
    } catch (failure) {
      setError(
        failure.code === 'permission-denied'
          ? 'Firestore refused the deletion. Check linked fund access or try a smaller deletion.'
          : failure.message,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={master ? 'Master Delete' : 'Delete archived funds'}
      onClose={() => !busy && onClose()}
    >
      <p>
        {master
          ? 'Permanently erase your ledger, funds, income, expenses, categories, recurring entries, and settings. Your sign-in account stays active.'
          : 'Permanently erase the selected archived fund and its linked records. Transfers involving those funds will also be removed from the other fund. Any portion of a receipt allocated elsewhere will be kept.'}
      </p>
      {!master && (
        <ComicSelect
          label="ARCHIVED FUND TO DELETE"
          value={selectedFundId}
          disabled={busy}
          options={archivedFunds.map(({ id, name }) => [id, name])}
          onChange={(fundId) => {
            setSelectedFundId(fundId);
            setConfirmation('');
            setError('');
          }}
        />
      )}
      {(!master || reviewed) && (
        <>
          <Field label={`TYPE ${phrase} TO CONFIRM`}>
            <input
              value={confirmation}
              autoComplete="off"
              onChange={(event) => setConfirmation(event.target.value)}
            />
          </Field>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
      <div className="confirm-actions erase-ledger-actions">
        {master && !reviewed ? (
          <Button type="button" onClick={() => setReviewed(true)}>
            CONTINUE TO CONFIRMATION
          </Button>
        ) : (
          <Button
            type="button"
            disabled={busy || confirmation !== phrase || (!master && !selectedFundId)}
            onClick={() => void erase()}
          >
            {busy ? 'DELETING…' : phrase}
          </Button>
        )}
        <Button type="button" variant="paper" disabled={busy} onClick={onClose}>
          {master ? 'CANCEL' : 'KEEP ARCHIVED FUNDS'}
        </Button>
      </div>
    </Modal>
  );
}
