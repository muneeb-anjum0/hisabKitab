import { Modal } from '../comic/Comic';
import { transferFundIds } from '../../lib/calculations';
import { money } from '../../lib/currency';
import { friendlyDate } from '../../lib/dates';

export default function CompactTransactionRow({ item, funds, onOpen, onEdit, onDelete }) {
  const fund = funds.find((entry) => entry.id === item.fundId);
  const endpoints = transferFundIds(item);
  const source = funds.find((entry) => entry.id === endpoints.sourceFundId);
  const destination = funds.find((entry) => entry.id === endpoints.destinationFundId);
  const title = item.type === 'transfer' ? 'Transfer' : item.description;
  const detail =
    item.type === 'transfer'
      ? `${source?.name || 'Unknown fund'} → ${destination?.name || 'Unknown fund'}`
      : item.type === 'income'
        ? 'Money received'
        : item.type === 'historicalTransfer'
          ? 'Previous fund transfer'
          : fund?.name || 'Unknown fund';
  return (
    <article className={`activity-entry activity-entry-${item.type}`}>
      <button
        type="button"
        className="activity-entry-copy"
        onClick={onOpen}
        aria-label={`View details for ${title}: ${detail}`}
      >
        <strong title={title}>{title}</strong>
        <span className="activity-entry-meta">
          {detail} <i aria-hidden="true">·</i> {friendlyDate(item.activityDate || item.date)}
        </span>
      </button>
      <div className="activity-entry-end">
        <b>
          {item.type === 'income' ? '+' : item.type === 'expense' ? '−' : ''}
          {money(Math.abs(item.amount))}
        </b>
        {(onEdit || onDelete) && (
          <details className="activity-entry-menu">
            <summary aria-label={`Actions for ${title}`} title="Actions">
              <span aria-hidden="true">···</span>
            </summary>
            <div>
              {onEdit && <button onClick={onEdit}>Edit</button>}
              {onDelete && (
                <button onClick={onDelete}>
                  {item.type === 'transfer' ? 'Reverse' : 'Delete'}
                </button>
              )}
            </div>
          </details>
        )}
      </div>
    </article>
  );
}

export function TransactionDetails({ item, funds, categories, paidFromLabel, onClose }) {
  const fund = funds.find((entry) => entry.id === item.fundId);
  const category = categories.find((entry) => entry.id === item.categoryId);
  const { sourceFundId, destinationFundId } = transferFundIds(item);
  const source = funds.find((entry) => entry.id === sourceFundId);
  const destination = funds.find((entry) => entry.id === destinationFundId);
  const rows = [
    [
      'DATE',
      new Date(
        `${String(item.activityDate || item.date).slice(0, 10)}T12:00:00`,
      ).toLocaleDateString('en-PK', { dateStyle: 'long' }),
    ],
    item.type === 'income' &&
      item.originalAmount !== undefined &&
      item.originalAmount !== item.amount && ['FULL RECEIPT', money(item.originalAmount)],
    item.type === 'expense' && ['FUND', fund?.name || 'Unknown fund'],
    item.type === 'expense' && category && ['CATEGORY', category.name],
    item.type === 'transfer' && ['FROM', source?.name || 'Unknown fund'],
    item.type === 'transfer' && ['TO', destination?.name || 'Unknown fund'],
    paidFromLabel && ['MONEY LOT', paidFromLabel],
    item.note && ['NOTE', item.note],
  ].filter(Boolean);
  return (
    <Modal title="TRANSACTION DETAILS" onClose={onClose}>
      <div className={`activity-detail activity-detail-${item.type}`}>
        <small>
          {item.type === 'income'
            ? 'MONEY RECEIVED'
            : item.type === 'transfer'
              ? 'TRANSFER'
              : item.type === 'historicalTransfer'
                ? 'PREVIOUS FUND TRANSFER'
                : 'EXPENSE'}
        </small>
        <strong>{item.type === 'transfer' ? 'Transfer' : item.description}</strong>
        <b>
          {item.type === 'income' ? '+' : item.type === 'expense' ? '−' : ''}
          {money(Math.abs(item.amount))}
        </b>
        {item.type === 'income' &&
          item.originalAmount !== undefined &&
          item.originalAmount !== item.amount && (
            <p>
              This view shows only the selected active-fund portion. Editing or deleting affects the
              entire receipt and all its allocations, including archived funds.
            </p>
          )}
        <dl>
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Modal>
  );
}
