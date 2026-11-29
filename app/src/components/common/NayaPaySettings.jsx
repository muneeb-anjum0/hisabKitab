import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/auth';
import { useData } from '../../contexts/data';
import { Button, ComicSelect } from '../comic/Comic';
import { NayaPayImport } from '../../lib/nayapayImport';

export default function NayaPaySettings() {
  const { user } = useAuth();
  const data = useData();
  const native = window.Capacitor?.isNativePlatform?.() === true;
  const funds = useMemo(() => {
    const ids = new Set(
      data.memberships
        .filter((item) => item.userId === user.uid && ['owner', 'editor'].includes(item.role))
        .map((item) => item.fundId),
    );
    return data.funds.filter((fund) => !fund.archived && ids.has(fund.id));
  }, [data.funds, data.memberships, user.uid]);
  const [status, setStatus] = useState(null);
  const [fundId, setFundId] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!native) return undefined;
    let mounted = true;
    const check = async () => {
      try {
        const result = await NayaPayImport.status();
        if (!mounted) return;
        setStatus(result);
        setFundId((current) => current || (result.owner === user.uid ? result.fundId : '') || '');
      } catch {
        if (mounted) setMessage('Could not check notification access.');
      }
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => {
      mounted = false;
      document.removeEventListener('visibilitychange', check);
    };
  }, [native, user.uid]);
  if (!native) return null;
  const enabled = status?.enabled && status.owner === user.uid;
  const save = async () => {
    try {
      setMessage('');
      await NayaPayImport.configure({ owner: user.uid, fundId });
      const next = await NayaPayImport.status();
      setStatus(next);
      window.dispatchEvent(new Event('hk-nayapay-changed'));
      if (!next.access) await NayaPayImport.openAccess();
      else setMessage('NayaPay auto-logging is on for the selected fund.');
    } catch (error) {
      setMessage(error.message || 'Could not enable NayaPay auto-logging.');
    }
  };
  return (
    <div className="panel settings">
      <details className="category-settings profile-accordion">
        <summary role="button">
          <span>NAYAPAY AUTO-LOG</span>
          <b>OPEN</b>
        </summary>
        <div className="category-settings-body nayapay-settings">
          <ul className="nayapay-summary">
            <li>Logs supported NayaPay notifications to your chosen fund.</li>
            <li>Android grants notification access broadly; HisabKitab only processes NayaPay.</li>
            <li>Details stay on this device until imported while the app is open and online.</li>
            <li>Check Activity for accuracy. Fund changes apply to future notifications.</li>
          </ul>
          {funds.length ? (
            <ComicSelect
              label="AUTO-LOG TO FUND"
              value={fundId}
              onChange={setFundId}
              placeholder="Pick a fund"
              options={funds.map((fund) => [fund.id, fund.name])}
            />
          ) : (
            <p>Create or restore a fund first.</p>
          )}
          {enabled && (
            <p className="nayapay-access-status">
              {status.access
                ? 'Notification access is on.'
                : 'Notification access is off. Open settings and allow HisabKitab access.'}
            </p>
          )}
          <div className="nayapay-actions">
            <Button
              type="button"
              disabled={!funds.some((fund) => fund.id === fundId)}
              onClick={save}
            >
              {enabled ? 'SAVE FUND / CHECK ACCESS' : 'ENABLE NAYAPAY AUTO-LOG'}
            </Button>
            {enabled && (
              <Button
                type="button"
                variant="paper"
                onClick={async () => {
                  try {
                    await NayaPayImport.disable();
                    window.dispatchEvent(new Event('hk-nayapay-changed'));
                    setStatus(await NayaPayImport.status());
                    setMessage(
                      'Auto-logging is off. Previously captured entries may still be imported.',
                    );
                  } catch (error) {
                    setMessage(error.message || 'Could not turn off auto-logging.');
                  }
                }}
              >
                TURN OFF
              </Button>
            )}
          </div>
          {status?.overflow && (
            <p className="form-error">
              The pending queue is full. Open the app online to process entries; some notifications
              may have been missed.
            </p>
          )}
          {message && <p role="status">{message}</p>}
        </div>
      </details>
    </div>
  );
}
