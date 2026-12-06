import EraseLedgerDialog from '../components/common/EraseLedgerDialog';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/auth';
import { useData } from '../contexts/data';
import { Button, Modal } from '../components/comic/Comic';
import { exportAccountBackup, restoreAccountBackup } from '../services/dataService';
import { parseAccountBackup } from '../lib/accountBackup';
import { exportJsonFile } from '../lib/fileExport';

export default function Profile() {
  const auth = useAuth();
  const [eraseOpen, setEraseOpen] = useState(false);
  const data = useData();
  const [category, setCategory] = useState('');
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [deletingCategory, setDeletingCategory] = useState(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupError, setBackupError] = useState('');
  const [restoreFile, setRestoreFile] = useState(null);
  const restoreInput = useRef(null);
  const firstName =
    auth.user?.displayName?.trim().split(/\s+/)[0] || auth.user?.email?.split('@')[0] || 'Friend';
  const emailName = auth.user?.email?.split('@')[0] || '';
  const downloadBackup = async () => {
    setBackupBusy(true);
    setBackupError('');
    try {
      const backup = await exportAccountBackup(auth.user.uid);
      await exportJsonFile(
        `HisabKitab-backup-${new Date().toISOString().slice(0, 10)}.json`,
        backup,
      );
    } catch (error) {
      setBackupError(error.message);
    } finally {
      setBackupBusy(false);
    }
  };
  const restoreBackup = async () => {
    if (!restoreFile) return;
    setBackupBusy(true);
    setBackupError('');
    try {
      const backup = parseAccountBackup(await restoreFile.text(), auth.user.uid);
      await restoreAccountBackup(auth.user.uid, backup);
      await data.refresh({ forceServer: true });
      setRestoreFile(null);
      if (restoreInput.current) restoreInput.current.value = '';
      data.setToast({ type: 'success', message: 'ACCOUNT RESTORED.' });
    } catch (error) {
      setBackupError(error.message);
    } finally {
      setBackupBusy(false);
    }
  };
  return (
    <>
      <div className="page-title compact">
        <span className="kicker">BEHIND THE BOOK</span>
        <h1>PROFILE</h1>
      </div>
      <section className="profile-grid">
        <div className="panel identity">
          <div className="big-avatar">{firstName[0]}</div>
          <h2>{firstName}</h2>
          <p>{emailName}</p>
          <Button
            variant="paper"
            onClick={() => {
              setLogoutError('');
              setConfirmLogout(true);
            }}
          >
            LOG OUT
          </Button>
        </div>
        <div className="panel appearance-setting">
          <div>
            <strong>DARK MODE</strong>
            <p>A quieter look for your book. Your colors stay easy to spot.</p>
          </div>
          <button
            type="button"
            className="theme-switch"
            role="switch"
            aria-label="Dark mode"
            aria-checked={Boolean(data.darkMode)}
            onClick={() => void data.updateDarkMode(!data.darkMode).catch(() => {})}
          >
            <span>{data.darkMode ? 'ON' : 'OFF'}</span>
            <i aria-hidden="true" />
          </button>
        </div>
        <div className="panel settings">
          <details className="category-settings">
            <summary role="button">
              <span>CATEGORIES</span>
              <b>OPEN</b>
            </summary>
            <div className="category-settings-body">
              <p>Add useful categories or delete any you no longer need.</p>
              {data.categories.length > 0 && (
                <div className="category-cloud">
                  {data.categories.map((item) => (
                    <span key={item.id}>
                      {item.symbol} {item.name}
                      <button
                        type="button"
                        onClick={() => setDeletingCategory(item)}
                        aria-label={`Delete ${item.name}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (!category.trim()) return;
                  await data.addCategory(category.trim());
                  setCategory('');
                }}
              >
                <label className="field">
                  <span>NEW CATEGORY</span>
                  <input
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                    maxLength="30"
                    placeholder="Pets, Gifts…"
                  />
                </label>
                <Button disabled={!category.trim()}>ADD CATEGORY</Button>
              </form>
            </div>
          </details>
        </div>
        <div className="panel settings">
          <details className="category-settings profile-accordion">
            <summary role="button">
              <span>BACKUP &amp; RESTORE</span>
              <b>OPEN</b>
            </summary>
            <div className="category-settings-body account-backup">
              <div className="backup-section">
                <p>Save a copy of your Funds, income, spending, and recurring entries.</p>
                <Button
                  type="button"
                  onClick={downloadBackup}
                  disabled={backupBusy || !navigator.onLine}
                >
                  EXPORT BACKUP
                </Button>
              </div>
              <div className="backup-section backup-restore-section">
                <p>
                  Restore a backup from this account into an empty account. If interrupted, use the
                  same file to resume.
                </p>
                <div className="backup-actions">
                  <Button
                    type="button"
                    variant="paper"
                    onClick={() => restoreInput.current?.click()}
                  >
                    CHOOSE BACKUP FILE
                  </Button>
                  <input
                    className="visually-hidden-file"
                    ref={restoreInput}
                    type="file"
                    accept=".json,application/json"
                    aria-label="Choose HisabKitab backup"
                    onChange={(event) => setRestoreFile(event.target.files?.[0] || null)}
                  />
                  <Button
                    type="button"
                    variant="paper"
                    disabled={!restoreFile || backupBusy || !navigator.onLine}
                    onClick={restoreBackup}
                  >
                    RESTORE BACKUP
                  </Button>
                </div>
                <span className="backup-file-name" role="status">
                  {restoreFile?.name || 'No file selected'}
                </span>
              </div>
              {backupError && (
                <p className="form-error" role="alert">
                  {backupError}
                </p>
              )}
            </div>
          </details>
        </div>
        {window.Capacitor?.isNativePlatform?.() && (
          <div className="panel settings">
            <Link className="recurring-link" to="/profile/bank-notifications">
              <span>BANK NOTIFICATIONS</span>
              <b>OPEN →</b>
            </Link>
          </div>
        )}
        <div className="panel settings">
          <Link className="recurring-link" to="/profile/recurring">
            <span>RECURRING MONEY</span>
            <b>OPEN →</b>
          </Link>
        </div>
        <div className="panel settings">
          <button
            type="button"
            className="recurring-link"
            aria-haspopup="dialog"
            onClick={() => setEraseOpen(true)}
          >
            <span>MASTER DELETE</span>
            <b>OPEN →</b>
          </button>
        </div>
        <div className="panel pwa-note web-install-note">
          <b>PUT IT IN YOUR POCKET</b>
          <p>
            Install HisabKitab from your browser menu for a full-screen application and cached
            shell.
          </p>
        </div>
      </section>
      {eraseOpen && <EraseLedgerDialog master onClose={() => setEraseOpen(false)} />}
      {confirmLogout && (
        <Modal
          title="LOG OUT?"
          onClose={() => {
            if (!logoutBusy) setConfirmLogout(false);
          }}
        >
          <p>Are you sure you want to log out of HisabKitab?</p>
          {logoutError && (
            <p className="form-error" role="alert">
              {logoutError}
            </p>
          )}
          <div className="confirm-actions">
            <Button variant="paper" disabled={logoutBusy} onClick={() => setConfirmLogout(false)}>
              CANCEL
            </Button>
            <Button
              disabled={logoutBusy}
              onClick={async () => {
                setLogoutBusy(true);
                setLogoutError('');
                try {
                  await auth.logout();
                } catch (error) {
                  setLogoutError(error.message || 'Could not log out. Please try again.');
                  setLogoutBusy(false);
                }
              }}
            >
              {logoutBusy ? 'LOGGING OUT…' : 'LOG OUT'}
            </Button>
          </div>
        </Modal>
      )}
      {deletingCategory && (
        <DeleteCategory
          category={deletingCategory}
          usageCount={
            data.transactions.filter((item) => item.categoryId === deletingCategory.id).length
          }
          onClose={() => setDeletingCategory(null)}
          onDelete={async () => {
            await data.removeCategory(deletingCategory);
            setDeletingCategory(null);
          }}
        />
      )}
    </>
  );
}

function DeleteCategory({ category, usageCount, onClose, onDelete }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal title={`DELETE “${category.name}”?`} onClose={onClose}>
      <p className="category-delete-copy">
        Remove {category.symbol} {category.name} from future choices?
        {usageCount > 0 &&
          ` Your ${usageCount} existing expense${usageCount === 1 ? '' : 's'} will remain.`}
      </p>
      {error && <p className="form-error">{error}</p>}
      <div className="confirm-actions">
        <Button variant="paper" onClick={onClose} disabled={busy}>
          CANCEL
        </Button>
        <Button
          className="danger-button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onDelete();
            } catch (deleteError) {
              setError(deleteError.message);
              setBusy(false);
            }
          }}
        >
          {busy ? 'DELETING…' : 'DELETE CATEGORY'}
        </Button>
      </div>
    </Modal>
  );
}
