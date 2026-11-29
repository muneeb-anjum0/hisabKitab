import { registerPlugin } from '@capacitor/core';
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from './firebaseDb';
import { localISO } from './dates';

export const NayaPayImport = registerPlugin('NayaPayImport');

// A server-side marker and ledger entry are committed together, making retries safe.
export async function importNayaPayEntry(uid, entry) {
  if (!navigator.onLine)
    throw new Error('Waiting for an internet connection to import NayaPay entries.');
  if (
    !/^[a-f0-9]{64}$/.test(entry.id) ||
    entry.owner !== uid ||
    !entry.fundId ||
    !['expense', 'income'].includes(entry.type) ||
    !Number.isFinite(entry.amount) ||
    entry.amount <= 0 ||
    entry.amount >= 1e12 ||
    !Number.isFinite(entry.timestamp)
  )
    throw new Error('Invalid NayaPay entry.');
  const marker = doc(db, 'users', uid, 'nayapayImports', entry.id);
  const record = doc(
    db,
    entry.type === 'expense' ? 'transactions' : 'remittances',
    `nayapay_${entry.id}`,
  );
  const allocation = doc(db, 'allocations', `nayapay_${entry.id}`);
  const date = localISO(new Date(entry.timestamp));
  const name = String(entry.description || '')
    .trim()
    .slice(0, 80);
  if (!name) throw new Error('NayaPay entry has no name.');
  return runTransaction(db, async (transaction) => {
    if ((await transaction.get(marker)).exists()) return false;
    const createdAt = serverTimestamp();
    if (entry.type === 'expense') {
      transaction.set(record, {
        fundId: entry.fundId,
        userId: uid,
        type: 'expense',
        amount: entry.amount,
        description: name,
        categoryId: 'other',
        date,
        note: 'Automatically logged from NayaPay.',
        createdAt,
        updatedAt: createdAt,
      });
    } else {
      transaction.set(record, {
        ownerId: uid,
        sender: name,
        totalAmount: entry.amount,
        receivedAt: date,
        currency: 'PKR',
        note: 'Automatically logged from NayaPay.',
        createdAt,
        updatedAt: createdAt,
      });
      transaction.set(allocation, {
        remittanceId: record.id,
        fundId: entry.fundId,
        amount: entry.amount,
        source: name,
        receivedAt: date,
        createdAt,
      });
    }
    transaction.set(marker, { fundId: entry.fundId, type: entry.type, createdAt });
    return true;
  });
}
