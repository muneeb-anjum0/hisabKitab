import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/auth';
import { useData } from '../contexts/data';
import {
  fundExportRows,
  fundTotals,
  moneyLotSummary,
  moneyLotUsageLabel,
} from '../lib/calculations';
import { friendlyDate } from '../lib/dates';
import { money } from '../lib/currency';
import { Button, ComicSelect, Modal, Field, Progress, Empty } from '../components/comic/Comic';
import CompactTransactionRow, {
  TransactionDetails,
} from '../components/common/CompactTransactionRow';
import FundManagement from '../components/common/FundManagement';
import QuickAdd from '../components/forms/QuickAdd';
import { exportXlsxFile } from '../lib/fileExport';

export default function FundDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const data = useData();
  const { user } = useAuth();
  const [expandedFundId, setExpandedFundId] = useState(null);
  const summaryOpen = expandedFundId === id;
  const [showMembers, setShowMembers] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [selectedEntry, setSelectedEntry] = useState(null);
  const fund = data.funds.find((item) => item.id === id);
  if (!fund)
    return <Empty title="FUND NOT FOUND.">This Fund may have been archived or removed.</Empty>;
  const totals = fundTotals(id, data.allocations, data.transactions);
  const lotSummary = moneyLotSummary(id, data.allocations, data.remittances, data.transactions);
  const transactions = data.transactions
    .filter((item) => item.fundId === id)
    .sort((a, b) => {
      const byDate = String(b.date || '').localeCompare(String(a.date || ''));
      if (byDate) return byDate;
      const created = (value) =>
        typeof value?.toMillis === 'function' ? value.toMillis() : Date.parse(value || 0) || 0;
      return (
        created(b.createdAt) - created(a.createdAt) || String(b.id).localeCompare(String(a.id))
      );
    });
  const members = data.memberships.filter((item) => item.fundId === id);
  const currentMembership = members.find((item) => item.userId === user.uid);
  const owner = currentMembership?.role === 'owner';
  const canEdit = ['owner', 'editor'].includes(currentMembership?.role);
  const editableFundIds = new Set(
    data.memberships
      .filter(
        (membership) =>
          membership.userId === user.uid && ['owner', 'editor'].includes(membership.role),
      )
      .map((membership) => membership.fundId),
  );
  const exportFund = async () => {
    const safeName =
      fund.name
        .trim()
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '') || 'Fund';
    const rows = fundExportRows(
      fund,
      data.allocations,
      data.transactions,
      data.remittances,
      data.categories,
    );
    try {
      const result = await exportXlsxFile(
        `HisabKitab-${safeName}.xlsx`,
        rows,
        `${fund.name} ledger`,
        fund.name,
      );
      data.setToast({
        type: 'success',
        message: result === 'shared' ? 'FUND BOOK READY. SEND THE RECEIPTS!' : 'FUND EXPORTED!',
      });
    } catch (error) {
      if (error?.name !== 'AbortError')
        data.setToast({
          type: 'error',
          message: "FUND BOOK WOULDN'T LEAVE THE BUILDING.",
        });
    }
  };
  return (
    <>
      <button className="back-link" onClick={() => navigate('/funds')}>
        ← ALL FUNDS
      </button>
      {fund.archived && owner && (
        <div className="archived-restore-action">
          <Button
            variant="paper"
            onClick={() =>
              data
                .updateFund(fund.id, { archived: false })
                .catch((error) => data.setToast({ type: 'error', message: error.message }))
            }
          >
            RESTORE FUND
          </Button>
        </div>
      )}
      <section
        className={`fund-detail-hero ${fund.accent}${summaryOpen ? '' : ' summary-collapsed'}`}
      >
        <div>
          <span>{fund.type === 'shared' ? 'SHARED FUND' : 'PERSONAL FUND'}</span>
          <h1>{fund.name}</h1>
          <p>
            {members.length} member{members.length !== 1 ? 's' : ''} · {lotSummary.lots.length}{' '}
            money lot
            {lotSummary.lots.length !== 1 ? 's' : ''}
          </p>
          <button
            type="button"
            className="fund-summary-toggle"
            aria-expanded={summaryOpen}
            aria-controls="fund-summary-balance"
            aria-label={summaryOpen ? 'Hide fund balance' : 'Show fund balance'}
            onClick={() => setExpandedFundId(summaryOpen ? null : id)}
          >
            <b aria-hidden="true">{summaryOpen ? '−' : '+'}</b>
          </button>
        </div>
        <div id="fund-summary-balance" hidden={!summaryOpen}>
          <small>CURRENTLY AVAILABLE</small>
          <strong>{money(totals.remaining)}</strong>
          <div className="fund-hero-stats">
            <span>
              RECEIVED <b>{money(totals.allocated + Math.max(0, totals.adjustments))}</b>
            </span>
            <span>
              SPENT <b>{money(totals.spent)}</b>
            </span>
          </div>
          <Progress
            spendingColors
            value={totals.spent}
            max={totals.allocated}
            label={`${money(totals.spent)} spent`}
          />
        </div>
      </section>
      {Number(fund.goalAmount) > 0 && (
        <section className="fund-detail-goal" aria-label="Savings goal progress">
          <div>
            <span>SAVINGS GOAL</span>
            <strong>
              {money(Math.max(0, totals.remaining))} <small>of {money(fund.goalAmount)}</small>
            </strong>
          </div>
          <b>
            {Math.min(100, Math.round((Math.max(0, totals.remaining) / fund.goalAmount) * 100))}%
          </b>
          <i aria-hidden="true">
            <span
              style={{
                width: `${Math.min(100, (Math.max(0, totals.remaining) / fund.goalAmount) * 100)}%`,
              }}
            />
          </i>
        </section>
      )}
      <div className={`detail-actions ${actionsOpen ? 'open' : ''}`}>
        <button
          className="detail-actions-toggle"
          aria-expanded={actionsOpen}
          onClick={() => setActionsOpen((current) => !current)}
        >
          <span>FUND ACTIONS</span>
          <b>{actionsOpen ? 'CLOSE ×' : 'OPEN +'}</b>
        </button>
        <div className="detail-actions-menu">
          <FundManagement fund={fund} owner={owner} detail onChoose={() => setActionsOpen(false)} />
          <Button
            variant="paper"
            onClick={() => {
              setActionsOpen(false);
              exportFund();
            }}
          >
            ↓ EXPORT
          </Button>
          {fund.type === 'shared' && (
            <Button
              variant="paper"
              onClick={() => {
                setActionsOpen(false);
                setShowMembers(true);
              }}
            >
              MEMBERS ({members.length})
            </Button>
          )}
        </div>
      </div>
      <div className="section-heading lot-heading">
        <div>
          <span className="kicker">BATCH BY BATCH</span>
          <h2>MONEY LOTS</h2>
        </div>
      </div>
      <section className="money-lots">
        {lotSummary.lots.length ? (
          [...lotSummary.lots].reverse().map((lot) => (
            <article className="money-lot" key={lot.id}>
              <header>
                <span>{lot.kind === 'transfer' ? 'TRANSFER LOT' : 'MONEY LOT'}</span>
                <b>#{String(lot.number).padStart(2, '0')}</b>
              </header>
              <div className="money-lot-primary">
                <div>
                  <small>RECEIVED</small>
                  <strong>{money(lot.originalAmount)}</strong>
                </div>
                <span>{friendlyDate(lot.receivedAt)}</span>
              </div>
              <p className="money-lot-source">
                {lot.kind === 'transfer' ? 'FROM TRANSFER' : `FROM ${lot.source}`}
              </p>
              <div className="money-lot-breakdown">
                <span>
                  SPENT <b>{money(lot.spent)}</b>
                </span>
                <span>
                  AVAILABLE <b>{money(lot.remaining)}</b>
                </span>
              </div>
              <Progress
                spendingColors
                value={lot.spent}
                max={lot.originalAmount}
                label={`${Math.round((lot.remaining / lot.originalAmount) * 100) || 0}% left`}
              />
            </article>
          ))
        ) : (
          <Empty title="NO MONEY LOTS YET.">
            When money arrives for this Fund, each allocation will land here.
          </Empty>
        )}
      </section>
      <div className="section-heading">
        <div>
          <span className="kicker red">MONEY TRAIL</span>
          <h2>FUND ACTIVITY</h2>
        </div>
      </div>
      <section className="panel ledger-panel activity-ledger fund-detail-ledger">
        {transactions.length ? (
          transactions.map((item) => {
            const paidFromLabel = moneyLotUsageLabel(item, lotSummary.lots);

            return (
              <CompactTransactionRow
                key={item.id}
                item={item}
                funds={data.funds}
                onOpen={() => setSelectedEntry({ item, paidFromLabel })}
                onEdit={canEdit && item.type === 'expense' ? () => setEditing(item) : null}
                onDelete={
                  (item.type === 'expense' && canEdit) ||
                  (item.type === 'transfer' &&
                    editableFundIds.has(item.fundId) &&
                    editableFundIds.has(item.counterpartyFundId))
                    ? () => setDeleting(item)
                    : null
                }
              />
            );
          })
        ) : (
          <Empty>There are no transactions in this Fund yet.</Empty>
        )}
      </section>
      {selectedEntry && (
        <TransactionDetails
          {...selectedEntry}
          funds={data.funds}
          categories={data.categories}
          onClose={() => setSelectedEntry(null)}
        />
      )}
      {showMembers && (
        <Members
          fund={fund}
          members={members}
          data={data}
          isOwner={owner}
          onClose={() => setShowMembers(false)}
        />
      )}
      {editing && <QuickAdd edit={editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <DeleteExpense
          item={deleting}
          onClose={() => setDeleting(null)}
          onDelete={async () => {
            if (deleting.type === 'transfer') await data.removeTransfer(deleting);
            else await data.removeTransaction(deleting.id);
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}

function DeleteExpense({ item, onClose, onDelete }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal
      title={item.type === 'transfer' ? 'REVERSE THIS TRANSFER?' : 'DELETE THIS EXPENSE?'}
      onClose={onClose}
    >
      <div className="delete-preview">
        <strong>{money(item.amount)}</strong>
        <span>{item.description}</span>
      </div>
      <p>
        {item.type === 'transfer'
          ? 'Both Transfer In and Transfer Out will be removed. Balances and Money Lots will return to their pre-transfer state.'
          : 'The Fund balance and Money Lot history will be recalculated immediately.'}
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="confirm-actions">
        <Button variant="paper" onClick={onClose} disabled={busy}>
          CANCEL
        </Button>
        <Button
          className="danger-button"
          onClick={async () => {
            setBusy(true);
            try {
              await onDelete();
            } catch (deleteError) {
              setError(deleteError.message);
              setBusy(false);
            }
          }}
          disabled={busy}
        >
          {busy
            ? item.type === 'transfer'
              ? 'REVERSING…'
              : 'DELETING…'
            : item.type === 'transfer'
              ? 'REVERSE TRANSFER'
              : 'DELETE EXPENSE'}
        </Button>
      </div>
    </Modal>
  );
}

function Members({ fund, members, data, isOwner, onClose }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('editor');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const add = async (event) => {
    event.preventDefault();
    if (!email || busy) return;
    setBusy(true);
    setError('');
    try {
      await data.addMember(fund.id, email, role);
      setEmail('');
    } catch (addError) {
      setError(addError.message);
    } finally {
      setBusy(false);
    }
  };
  const quietly = (promise) => promise.catch(() => {});
  return (
    <Modal title="FUND MEMBERS" onClose={onClose}>
      <div className="member-list">
        {members.map((member) => (
          <div key={member.id}>
            <span className="avatar">
              {(member.displayName || member.email || 'Y')[0].toUpperCase()}
            </span>
            <p>
              <b>{member.displayName || member.email || 'You'}</b>
              <small>{member.email || 'Fund owner'}</small>
            </p>
            {isOwner && member.role !== 'owner' ? (
              <>
                <ComicSelect
                  compact
                  label={`ROLE FOR ${member.displayName || member.email}`}
                  value={member.role}
                  onChange={(nextRole) => quietly(data.updateMember(member.id, nextRole))}
                  options={[
                    ['editor', 'Editor'],
                    ['viewer', 'Viewer'],
                  ]}
                />
                <button
                  className="member-remove"
                  aria-label={`Remove ${member.displayName || member.email}`}
                  onClick={() => quietly(data.removeMember(member.id))}
                >
                  ×
                </button>
              </>
            ) : (
              <em>{member.role}</em>
            )}
          </div>
        ))}
      </div>
      {isOwner && (
        <form onSubmit={add}>
          <Field label="ADD REGISTERED USER BY EMAIL">
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="family@example.com"
            />
          </Field>
          <ComicSelect
            label="ROLE"
            value={role}
            onChange={setRole}
            options={[
              ['editor', 'Editor — can spend'],
              ['viewer', 'Viewer — read only'],
            ]}
          />
          {error && <p className="form-error">{error}</p>}
          <Button disabled={busy || !email}>{busy ? 'ADDING…' : 'ADD TO FUND'}</Button>
        </form>
      )}
    </Modal>
  );
}
