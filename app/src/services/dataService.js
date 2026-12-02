import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  getDocsFromServer,
  runTransaction,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  waitForPendingWrites,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebaseDb';
import { BACKUP_COLLECTIONS, BACKUP_VERSION, receiptsForOwnedFunds } from '../lib/accountBackup';
import { dueOccurrences } from '../lib/recurring';
import { inspectFundConversion, mainBookId } from '../lib/fundConversion';

const withTimestamps = (values) => ({
  ...values,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
});
const documents = (snapshot) => snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
// Firestore maps can arrive in a different field order on successive reads.
const stableLedgerJson = (value) =>
  JSON.stringify(value, (_, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]]),
        )
      : item,
  );
const localNow = () => new Date().toISOString();
const DEDUPE_WINDOW_MS = 2500;
const recentMutations = new Map();
const fingerprint = (kind, input) => {
  const serialized = `${kind}:${JSON.stringify(input)}`;
  let hash = 2166136261;
  for (let index = 0; index < serialized.length; index += 1) {
    hash ^= serialized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${kind}:${hash >>> 0}`;
};
const dedupeMutation = (kind, input, operation) => {
  const key = fingerprint(kind, input);
  const now = Date.now();
  const previous = recentMutations.get(key);
  if (previous && now - previous.createdAt < DEDUPE_WINDOW_MS) return previous.promise;
  const promise = Promise.resolve().then(operation);
  recentMutations.set(key, { createdAt: now, promise });
  for (const [candidate, entry] of recentMutations) {
    if (now - entry.createdAt >= DEDUPE_WINDOW_MS) recentMutations.delete(candidate);
  }
  return promise;
};
const queueWrite = (promise) => {
  promise.catch((error) =>
    window.dispatchEvent(new CustomEvent('hk-sync-error', { detail: error })),
  );
};

export const finishQueuedWrites = () => waitForPendingWrites(db);

export async function exportAccountBackup(uid) {
  await finishQueuedWrites();
  const settingsRequest = getDoc(doc(db, 'users', uid));
  const memberships = documents(
    await getDocs(query(collection(db, 'fundMembers'), where('userId', '==', uid))),
  );
  const ownedIds = memberships.filter((item) => item.role === 'owner').map((item) => item.fundId);
  const [remittances, categories, recurringRules] = await Promise.all([
    getDocs(query(collection(db, 'remittances'), where('ownerId', '==', uid))).then(documents),
    getDocs(query(collection(db, 'categories'), where('userId', '==', uid))).then(documents),
    getDocs(query(collection(db, 'recurringRules'), where('ownerId', '==', uid))).then(documents),
  ]);
  const funds = [];
  const allocations = [];
  const transactions = [];
  await Promise.all(
    ownedIds.map(async (fundId) => {
      const [fund, fundAllocations, fundTransactions] = await Promise.all([
        getDocs(query(collection(db, 'funds'), where(documentId(), '==', fundId))).then(documents),
        getDocs(query(collection(db, 'allocations'), where('fundId', '==', fundId))).then(
          documents,
        ),
        getDocs(query(collection(db, 'transactions'), where('fundId', '==', fundId))).then(
          documents,
        ),
      ]);
      funds.push(...fund);
      allocations.push(...fundAllocations);
      transactions.push(
        ...fundTransactions.filter(
          (item) => item.type !== 'transfer' || ownedIds.includes(item.counterpartyFundId),
        ),
      );
    }),
  );
  return {
    format: 'hisabkitab-account',
    version: BACKUP_VERSION,
    userId: uid,
    exportedAt: localNow(),
    spendingLimitPercent: (await settingsRequest).data()?.spendingLimitPercent ?? 70,
    darkMode: (await settingsRequest).data()?.darkMode === true,
    fundsEnabled: (await settingsRequest).data()?.fundsEnabled !== false,
    funds,
    allocations,
    transactions,
    remittances: receiptsForOwnedFunds(remittances, allocations, uid),
    categories,
    recurringRules: recurringRules.filter((item) => ownedIds.includes(item.fundId)),
  };
}

export async function restoreAccountBackup(uid, backup) {
  await finishQueuedWrites();
  const restoreKey = `hk-restore-in-progress:${uid}`;
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(backup)),
  );
  const backupToken = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const resuming = localStorage.getItem(restoreKey) === backupToken;
  const current = await Promise.all([
    getDocs(query(collection(db, 'fundMembers'), where('userId', '==', uid), limit(1))),
    getDocs(query(collection(db, 'remittances'), where('ownerId', '==', uid), limit(1))),
    getDocs(query(collection(db, 'categories'), where('userId', '==', uid), limit(1))),
    getDocs(query(collection(db, 'recurringRules'), where('ownerId', '==', uid), limit(1))),
  ]);
  if (current.some((snapshot) => !snapshot.empty) && !resuming)
    throw new Error('Restore requires an empty account so existing records cannot be overwritten.');
  localStorage.setItem(restoreKey, backupToken);

  const clean = ({ id, createdAt, updatedAt, pendingSync, ...fields }) => {
    void id;
    void createdAt;
    void updatedAt;
    void pendingSync;
    return {
      ...fields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
  };
  const cleanTransaction = (item) => {
    const fields = clean(item);
    if (fields.userId !== uid) {
      fields.originalUserId = fields.userId;
      fields.userId = uid;
    }
    return fields;
  };
  const commitRows = async (rows) => {
    for (let offset = 0; offset < rows.length; offset += 400) {
      const batch = writeBatch(db);
      const chunk = rows.slice(offset, offset + 400);
      const missing = resuming
        ? (
            await Promise.all(
              chunk.map(async (row) => ({
                ...row,
                exists: (await getDoc(doc(db, row.path))).exists(),
              })),
            )
          ).filter((row) => !row.exists)
        : chunk;
      missing.forEach(({ path, fields }) => batch.set(doc(db, path), fields));
      if (missing.length) await batch.commit();
    }
  };
  await commitRows(
    backup.funds.flatMap((fund) => [
      { path: `funds/${fund.id}`, fields: clean(fund) },
      {
        path: `fundMembers/${fund.id}_${uid}`,
        fields: {
          fundId: fund.id,
          userId: uid,
          role: 'owner',
          createdAt: serverTimestamp(),
        },
      },
    ]),
  );
  for (const name of ['remittances', 'allocations', 'categories', 'recurringRules'])
    await commitRows(
      backup[name].map((item) => ({
        path: `${name}/${item.id}`,
        fields: clean(item),
      })),
    );
  const expenses = backup.transactions.filter((item) => item.type !== 'transfer');
  await commitRows(
    expenses.map((item) => ({
      path: `transactions/${item.id}`,
      fields: cleanTransaction(item),
    })),
  );
  const transfers = backup.transactions.filter((item) => item.type === 'transfer');
  const pairs = new Map();
  transfers.forEach((item) => pairs.set(item.linkId, [...(pairs.get(item.linkId) || []), item]));
  for (const pair of pairs.values()) {
    if (
      pair.length !== 2 ||
      pair[0].counterpartyId !== pair[1].id ||
      pair[1].counterpartyId !== pair[0].id
    )
      throw new Error('Backup contains an incomplete transfer.');
    await commitRows(
      pair.map((item) => ({
        path: `transactions/${item.id}`,
        fields: cleanTransaction(item),
      })),
    );
  }
  if (backup.spendingLimitPercent !== undefined)
    await updateDoc(doc(db, 'users', uid), {
      spendingLimitPercent: backup.spendingLimitPercent,
      updatedAt: serverTimestamp(),
    });
  if (backup.fundsEnabled !== undefined)
    await updateDoc(doc(db, 'users', uid), {
      fundsEnabled: backup.fundsEnabled,
      updatedAt: serverTimestamp(),
    });
  if (backup.darkMode !== undefined)
    await updateDoc(doc(db, 'users', uid), {
      darkMode: backup.darkMode,
      updatedAt: serverTimestamp(),
    });
  localStorage.removeItem(restoreKey);
  return BACKUP_COLLECTIONS.reduce((count, name) => count + backup[name].length, 0);
}

// Conversion must inspect complete server data, not the capped, cached UI view.
export async function loadFundConversionPreview(uid) {
  if (!navigator.onLine) throw new Error('Connect to the internet before reviewing conversion.');
  await finishQueuedWrites();
  const [ownMembers, ownRemittances, ownRecurring] = await Promise.all([
    getDocsFromServer(query(collection(db, 'fundMembers'), where('userId', '==', uid))),
    getDocsFromServer(query(collection(db, 'remittances'), where('ownerId', '==', uid))),
    getDocsFromServer(query(collection(db, 'recurringRules'), where('ownerId', '==', uid))),
  ]);
  const memberships = documents(ownMembers);
  const ownedFundIds = memberships.map((item) => item.fundId);
  const chunks = Array.from({ length: Math.ceil(ownedFundIds.length / 10) }, (_, index) =>
    ownedFundIds.slice(index * 10, index * 10 + 10),
  );
  const parts = await Promise.all(
    chunks.map(async (ids) => {
      const [funds, allocations, transactions, allMembers] = await Promise.all([
        getDocsFromServer(query(collection(db, 'funds'), where(documentId(), 'in', ids))),
        getDocsFromServer(query(collection(db, 'allocations'), where('fundId', 'in', ids))),
        getDocsFromServer(query(collection(db, 'transactions'), where('fundId', 'in', ids))),
        getDocsFromServer(query(collection(db, 'fundMembers'), where('fundId', 'in', ids))),
      ]);
      return {
        funds: documents(funds),
        allocations: documents(allocations),
        transactions: documents(transactions),
        memberships: documents(allMembers),
      };
    }),
  );
  const snapshot = {
    uid,
    complete: true,
    funds: parts.flatMap((part) => part.funds),
    allocations: parts.flatMap((part) => part.allocations),
    transactions: parts.flatMap((part) => part.transactions),
    memberships: parts.flatMap((part) => part.memberships),
    remittances: documents(ownRemittances),
    recurringRules: documents(ownRecurring),
  };
  if (snapshot.funds.length !== ownedFundIds.length)
    throw new Error('Some funds could not be loaded. Conversion is unavailable.');
  return { snapshot, assessment: inspectFundConversion(snapshot) };
}

export async function eraseLedger(uid, master, selectedFundId) {
  const { snapshot } = await loadFundConversionPreview(uid);
  const funds = snapshot.funds.filter(
    (fund) => master || (fund.archived && fund.id === selectedFundId),
  );
  if (!master && !funds.length) throw new Error('That fund is no longer archived.');
  const ids = new Set(funds.map((fund) => fund.id));
  const allocations = snapshot.allocations.filter((row) => ids.has(row.fundId));
  const transactions = snapshot.transactions.filter(
    (row) => ids.has(row.fundId) || (row.type === 'transfer' && ids.has(row.counterpartyFundId)),
  );
  const removals = [
    ...funds.map((row) => ['funds', row]),
    ...snapshot.memberships.filter((row) => ids.has(row.fundId)).map((row) => ['fundMembers', row]),
    ...allocations.map((row) => ['allocations', row]),
    ...transactions.map((row) => ['transactions', row]),
    ...snapshot.recurringRules
      .filter((row) => master || ids.has(row.fundId))
      .map((row) => ['recurringRules', row]),
  ];
  const receiptIds = new Set(snapshot.remittances.map((row) => row.id));
  if (allocations.some((row) => !receiptIds.has(row.remittanceId)))
    throw new Error('Some linked income belongs to another account.');
  const updates = [];
  for (const receipt of snapshot.remittances) {
    const linked = allocations.filter((row) => row.remittanceId === receipt.id);
    if (!master && !linked.length) continue;
    const amount =
      Math.round((receipt.totalAmount - linked.reduce((sum, row) => sum + row.amount, 0)) * 100) /
      100;
    if (master || amount <= 0) removals.push(['remittances', receipt]);
    else updates.push([receipt, amount]);
  }
  const markers = documents(
    await getDocsFromServer(collection(db, 'users', uid, 'nayapayImports')),
  );
  const categories = master
    ? documents(
        await getDocsFromServer(query(collection(db, 'categories'), where('userId', '==', uid))),
      )
    : [];
  const markerPath = 'users/' + uid + '/nayapayImports';
  for (const marker of markers.filter((row) => master || ids.has(row.fundId)))
    removals.push([markerPath, marker]);
  for (const category of categories) removals.push(['categories', category]);
  if (removals.length + updates.length + Number(master) > 500)
    throw new Error(
      'This ledger is too large to delete in one operation. No records were removed.',
    );
  const commit = (removals, updates, reset) =>
    runTransaction(db, async (tx) => {
      const account = doc(db, 'users', uid);
      const rows = [...removals, ...updates.map(([row]) => ['remittances', row])];
      const refs = rows.map(([name, row]) => doc(db, name, row.id));
      const [profile, ...current] = await Promise.all([
        tx.get(account),
        ...refs.map((ref) => tx.get(ref)),
      ]);
      if (
        current.some(
          (record, index) =>
            !record.exists() ||
            Object.entries(rows[index][1]).some(
              ([key, value]) =>
                key !== 'id' && stableLedgerJson(record.get(key)) !== stableLedgerJson(value),
            ),
        )
      )
        throw new Error('The ledger changed. Review the deletion again.');
      for (const ref of refs.slice(0, removals.length)) tx.delete(ref);
      for (const [row, totalAmount] of updates)
        tx.update(doc(db, 'remittances', row.id), { totalAmount, updatedAt: serverTimestamp() });
      if (reset) tx.set(account, { email: profile.get('email') });
    });
  try {
    await commit(removals, updates, master);
  } catch (failure) {
    if (master || failure.code !== 'permission-denied') throw failure;
    // A large atomic write can exhaust the rules document-access budget.
    // Keep each receipt with its allocations and each transfer with its pair.
    const groups = new Map();
    const add = (key, row) => {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    };
    const cleanup = [];
    for (const entry of removals) {
      const [name, row] = entry;
      if (
        name === 'funds' ||
        name === 'fundMembers' ||
        (name === 'transactions' && row.type === 'historicalTransfer')
      )
        cleanup.push(entry);
      else if (name === 'allocations') add('receipt:' + row.remittanceId, entry);
      else if (name === 'remittances') add('receipt:' + row.id, entry);
      else if (name === 'transactions' && row.type === 'transfer')
        add('transfer:' + (row.linkId || [row.id, row.counterpartyId].sort().join(':')), entry);
      else add(name + ':' + row.id, entry);
    }
    let completed = 0;
    try {
      for (const [key, entries] of groups) {
        await commit(
          entries,
          updates.filter(([row]) => key === 'receipt:' + row.id),
          false,
        );
        completed += 1;
      }
      await commit(cleanup, [], false);
    } catch (error) {
      if (!completed) throw error;
      throw new Error(
        'Some linked records were deleted. The fund is still archived. Retry to continue.',
        { cause: error },
      );
    }
  }
}

export async function setFundsMode(uid, enabled, confirmed) {
  const account = doc(db, 'users', uid);
  if (enabled) return updateDoc(account, { fundsEnabled: true });
  const { snapshot, assessment } = await loadFundConversionPreview(uid);
  if (!confirmed || JSON.stringify(assessment) !== JSON.stringify(confirmed))
    throw new Error('The ledger changed. Close and reopen the confirmation.');
  const bookId = mainBookId(uid);
  const oldFunds = snapshot.funds.filter((fund) => fund.id !== bookId);
  const oldIds = new Set(oldFunds.map((fund) => fund.id));
  const rows = [
    ...snapshot.allocations.map((row) => ['allocations', row]),
    ...snapshot.transactions.map((row) => ['transactions', row]),
    ...snapshot.recurringRules.map((row) => ['recurringRules', row]),
  ].filter(([, row]) => oldIds.has(row.fundId));
  if (rows.length + oldFunds.length * 2 + 3 > 500)
    throw new Error('This ledger exceeds the atomic conversion limit.');
  await runTransaction(db, async (transaction) => {
    const book = doc(db, 'funds', bookId);
    const [settings, existingBook, ...records] = await Promise.all([
      transaction.get(account),
      transaction.get(book),
      ...rows.map(([name, row]) => transaction.get(doc(db, name, row.id))),
      ...oldFunds.map((fund) => transaction.get(doc(db, 'funds', fund.id))),
    ]);
    if (settings.data()?.fundsEnabled === false) return;
    const originals = [...rows.map(([, row]) => row), ...oldFunds];
    if (
      records.some(
        (record, index) =>
          !record.exists() ||
          stableLedgerJson({ id: record.id, ...record.data() }) !==
            stableLedgerJson(originals[index]),
      )
    )
      throw new Error('The ledger changed. Open the confirmation again.');
    if (!existingBook.exists()) {
      transaction.set(
        book,
        withTimestamps({
          name: 'Main Book',
          ownerId: uid,
          type: 'personal',
          accent: 'blue',
          archived: false,
        }),
      );
      transaction.set(doc(db, 'fundMembers', bookId + '_' + uid), {
        fundId: bookId,
        userId: uid,
        role: 'owner',
        createdAt: serverTimestamp(),
      });
    }
    for (const [name, row] of rows) {
      const fields = { fundId: bookId };
      if (name === 'transactions' && row.type === 'transfer') {
        fields.type = 'historicalTransfer';
        fields.description = 'Fund transfer';
      }
      if (name === 'transactions' && row.type === 'expense') {
        fields.preferredLotId = null;
        fields.lotUsages = [];
      }
      transaction.update(doc(db, name, row.id), fields);
    }
    for (const fund of oldFunds) {
      transaction.delete(doc(db, 'fundMembers', fund.id + '_' + uid));
      transaction.delete(doc(db, 'funds', fund.id));
    }
    transaction.update(account, { fundsEnabled: false });
  });
}

export async function loadUserData(uid) {
  const settingsRequest = getDoc(doc(db, 'users', uid));
  const membershipRequest = getDocs(
    query(collection(db, 'fundMembers'), where('userId', '==', uid)),
  );
  const remittanceRequest = getDocs(
    query(collection(db, 'remittances'), where('ownerId', '==', uid)),
  );
  const categoryRequest = getDocs(query(collection(db, 'categories'), where('userId', '==', uid)));
  const recurringRequest = getDocs(
    query(collection(db, 'recurringRules'), where('ownerId', '==', uid)),
  );
  const membershipSnapshot = await membershipRequest;
  const memberships = documents(membershipSnapshot);
  const fundIds = memberships.map((membership) => membership.fundId);
  const funds = [];
  const allocations = [];
  const transactions = [];

  const chunks = Array.from({ length: Math.ceil(fundIds.length / 10) }, (_, index) =>
    fundIds.slice(index * 10, index * 10 + 10),
  );
  const chunkResults = await Promise.all(
    chunks.map(async (ids) => {
      const [fundSnapshot, allocationSnapshot, transactionSnapshot] = await Promise.all([
        getDocs(query(collection(db, 'funds'), where(documentId(), 'in', ids))),
        getDocs(query(collection(db, 'allocations'), where('fundId', 'in', ids))),
        getDocs(
          query(
            collection(db, 'transactions'),
            where('fundId', 'in', ids),
            orderBy('date', 'desc'),
          ),
        ),
      ]);
      return {
        funds: documents(fundSnapshot),
        allocations: documents(allocationSnapshot),
        transactions: documents(transactionSnapshot),
      };
    }),
  );
  chunkResults.forEach((result) => {
    funds.push(...result.funds);
    allocations.push(...result.allocations);
    transactions.push(...result.transactions);
  });

  const [remittanceSnapshot, categorySnapshot, recurringSnapshot, settingsSnapshot] =
    await Promise.all([remittanceRequest, categoryRequest, recurringRequest, settingsRequest]);
  return {
    funds,
    memberships,
    allocations,
    transactions,
    remittances: documents(remittanceSnapshot),
    categories: documents(categorySnapshot),
    recurringRules: documents(recurringSnapshot),
    spendingLimitPercent: settingsSnapshot.data()?.spendingLimitPercent ?? 70,
    darkMode: settingsSnapshot.data()?.darkMode === true,
    fundsEnabled: settingsSnapshot.data()?.fundsEnabled !== false,
  };
}

export function updateSpendingLimit(uid, percent) {
  const spendingLimitPercent = Math.round(Number(percent));
  if (
    !Number.isFinite(spendingLimitPercent) ||
    spendingLimitPercent < 1 ||
    spendingLimitPercent > 100
  )
    throw new Error('Choose a spending limit between 1% and 100%.');
  queueWrite(
    updateDoc(doc(db, 'users', uid), {
      spendingLimitPercent,
      updatedAt: serverTimestamp(),
    }),
  );
  return Promise.resolve(spendingLimitPercent);
}

export function updateDarkMode(uid, enabled) {
  if (typeof enabled !== 'boolean') throw new Error('Choose a valid appearance setting.');
  queueWrite(
    updateDoc(doc(db, 'users', uid), {
      darkMode: enabled,
      updatedAt: serverTimestamp(),
    }),
  );
  return Promise.resolve(enabled);
}

export async function createRecurringRule(uid, values) {
  const ref = doc(collection(db, 'recurringRules'));
  const rule = { ...values, ownerId: uid, active: true };
  await setDoc(ref, withTimestamps(rule));
  return { id: ref.id, ...rule };
}
export async function updateRecurringRule(id, values) {
  await updateDoc(doc(db, 'recurringRules', id), {
    ...values,
    updatedAt: serverTimestamp(),
  });
  return { id, ...values };
}
export async function removeRecurringRule(id) {
  await deleteDoc(doc(db, 'recurringRules', id));
}

export async function processDueRecurring(uid, rules, today, existing = {}) {
  let created = 0;
  const transactionIds = new Set((existing.transactions || []).map((item) => item.id));
  const incomeIds = new Set((existing.remittances || []).map((item) => item.id));
  for (const rule of rules.filter((item) => item.active)) {
    for (const date of dueOccurrences(rule, today)) {
      const occurrenceId = `recurring_${rule.id}_${date}`;
      if (rule.type === 'expense') {
        const ref = doc(db, 'transactions', occurrenceId);
        if (transactionIds.has(occurrenceId)) continue;
        await setDoc(
          ref,
          withTimestamps({
            type: 'expense',
            userId: uid,
            fundId: rule.fundId,
            amount: Number(rule.amount),
            description: rule.description,
            note: 'Recurring entry',
            date,
            categoryId: rule.categoryId || 'other',
            recurringRuleId: rule.id,
          }),
        );
      } else {
        const ref = doc(db, 'remittances', occurrenceId);
        if (incomeIds.has(occurrenceId)) continue;
        const batch = writeBatch(db);
        batch.set(
          ref,
          withTimestamps({
            ownerId: uid,
            totalAmount: Number(rule.amount),
            sender: rule.description,
            note: 'Recurring income',
            receivedAt: date,
            currency: 'PKR',
            recurringRuleId: rule.id,
          }),
        );
        batch.set(doc(db, 'allocations', `${occurrenceId}_allocation`), {
          remittanceId: occurrenceId,
          fundId: rule.fundId,
          amount: Number(rule.amount),
          source: rule.description,
          receivedAt: date,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
      }
      created += 1;
    }
  }
  return created;
}

export function createFund(uid, values) {
  return dedupeMutation('create-fund', { uid, values }, () => {
    const fundRef = doc(collection(db, 'funds'));
    const batch = writeBatch(db);
    batch.set(fundRef, withTimestamps({ ...values, ownerId: uid, archived: false }));
    batch.set(doc(db, 'fundMembers', `${fundRef.id}_${uid}`), {
      fundId: fundRef.id,
      userId: uid,
      role: 'owner',
      createdAt: serverTimestamp(),
    });
    queueWrite(batch.commit());
    return {
      fund: {
        id: fundRef.id,
        ...values,
        ownerId: uid,
        archived: false,
        createdAt: localNow(),
        updatedAt: localNow(),
      },
      membership: {
        id: `${fundRef.id}_${uid}`,
        fundId: fundRef.id,
        userId: uid,
        role: 'owner',
        createdAt: localNow(),
      },
    };
  });
}

export function updateFund(id, values) {
  queueWrite(
    updateDoc(doc(db, 'funds', id), {
      ...values,
      updatedAt: serverTimestamp(),
    }),
  );
  return Promise.resolve({ id, ...values, updatedAt: localNow() });
}
export function reorderFunds(ids, funds = []) {
  const batch = writeBatch(db);
  ids.forEach((id, sortOrder) => {
    if (funds.find((fund) => fund.id === id)?.sortOrder === sortOrder) return;
    batch.update(doc(db, 'funds', id), {
      sortOrder,
      updatedAt: serverTimestamp(),
    });
  });
  queueWrite(batch.commit());
  return Promise.resolve(ids);
}
export function removeEmptyFund(id, uid) {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'fundMembers', `${id}_${uid}`));
  batch.delete(doc(db, 'funds', id));
  queueWrite(batch.commit());
  return Promise.resolve(id);
}
export function addTransaction(uid, values) {
  return dedupeMutation('add-transaction', { uid, values }, () => {
    const ref = doc(collection(db, 'transactions'));
    const createdAt = localNow();
    queueWrite(setDoc(ref, withTimestamps({ ...values, userId: uid })));
    return {
      id: ref.id,
      ...values,
      userId: uid,
      createdAt,
      updatedAt: createdAt,
      pendingSync: true,
    };
  });
}
export function updateTransaction(id, values) {
  queueWrite(
    updateDoc(doc(db, 'transactions', id), {
      ...values,
      updatedAt: serverTimestamp(),
    }),
  );
  return Promise.resolve({
    id,
    ...values,
    updatedAt: localNow(),
    pendingSync: true,
  });
}
export function removeTransaction(id) {
  queueWrite(deleteDoc(doc(db, 'transactions', id)));
  return Promise.resolve(id);
}

export function removeTransfer(transaction) {
  if (transaction?.type !== 'transfer' || !transaction.id || !transaction.counterpartyId)
    return Promise.reject(new Error('This transfer pair is incomplete and cannot be reversed.'));
  const batch = writeBatch(db);
  batch.delete(doc(db, 'transactions', transaction.id));
  batch.delete(doc(db, 'transactions', transaction.counterpartyId));
  queueWrite(batch.commit());
  return Promise.resolve({
    ids: [transaction.id, transaction.counterpartyId],
    linkId: transaction.linkId,
  });
}

export function createTransfer(
  uid,
  fromId,
  toId,
  amount,
  date,
  note,
  lotUsages = [],
  sourceFundName = '',
) {
  const input = {
    uid,
    fromId,
    toId,
    amount,
    date,
    note,
    lotUsages,
    sourceFundName,
  };
  return dedupeMutation('create-transfer', input, () => {
    const batch = writeBatch(db);
    const linkId = doc(collection(db, 'transactions')).id;
    const outRef = doc(db, 'transactions', `${linkId}_out`);
    const inRef = doc(db, 'transactions', `${linkId}_in`);
    batch.set(
      outRef,
      withTimestamps({
        fundId: fromId,
        sourceFundId: fromId,
        destinationFundId: toId,
        transferDirection: 'out',
        counterpartyFundId: toId,
        counterpartyId: inRef.id,
        userId: uid,
        type: 'transfer',
        amount: -amount,
        description: 'Transfer out',
        date,
        note,
        linkId,
        lotUsages,
      }),
    );
    batch.set(
      inRef,
      withTimestamps({
        fundId: toId,
        sourceFundId: fromId,
        destinationFundId: toId,
        transferDirection: 'in',
        counterpartyFundId: fromId,
        counterpartyId: outRef.id,
        userId: uid,
        type: 'transfer',
        amount,
        description: 'Transfer in',
        date,
        note,
        linkId,
        sourceFundName,
      }),
    );
    queueWrite(batch.commit());
    const createdAt = localNow();
    return [
      {
        id: outRef.id,
        fundId: fromId,
        sourceFundId: fromId,
        destinationFundId: toId,
        transferDirection: 'out',
        counterpartyFundId: toId,
        counterpartyId: inRef.id,
        userId: uid,
        type: 'transfer',
        amount: -amount,
        description: 'Transfer out',
        date,
        note,
        linkId,
        lotUsages,
        createdAt,
      },
      {
        id: inRef.id,
        fundId: toId,
        sourceFundId: fromId,
        destinationFundId: toId,
        transferDirection: 'in',
        counterpartyFundId: fromId,
        counterpartyId: outRef.id,
        userId: uid,
        type: 'transfer',
        amount,
        description: 'Transfer in',
        date,
        note,
        linkId,
        sourceFundName,
        createdAt,
      },
    ];
  });
}

export function createRemittance(uid, values, allocations) {
  return dedupeMutation('create-remittance', { uid, values, allocations }, () => {
    const remittanceRef = doc(collection(db, 'remittances'));
    const batch = writeBatch(db);
    batch.set(remittanceRef, withTimestamps({ ...values, ownerId: uid, currency: 'PKR' }));
    const allocationRows = allocations
      .filter((item) => item.amount > 0)
      .map((item) => ({ ref: doc(collection(db, 'allocations')), item }));
    allocationRows.forEach(({ ref, item }) =>
      batch.set(ref, {
        remittanceId: remittanceRef.id,
        fundId: item.fundId,
        amount: Number(item.amount),
        source: values.sender,
        receivedAt: values.receivedAt,
        createdAt: serverTimestamp(),
      }),
    );
    queueWrite(batch.commit());
    const createdAt = localNow();
    return {
      remittance: {
        id: remittanceRef.id,
        ...values,
        ownerId: uid,
        currency: 'PKR',
        createdAt,
      },
      allocations: allocationRows.map(({ ref, item }) => ({
        id: ref.id,
        remittanceId: remittanceRef.id,
        fundId: item.fundId,
        amount: Number(item.amount),
        source: values.sender,
        receivedAt: values.receivedAt,
        createdAt,
      })),
    };
  });
}

export function updateRemittance(id, values, allocations, existingAllocations = []) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'remittances', id), {
    ...values,
    updatedAt: serverTimestamp(),
  });
  const existingByFund = new Map(existingAllocations.map((item) => [item.fundId, item]));
  const nextFundIds = new Set();
  const nextAllocations = allocations
    .filter((item) => Number(item.amount) > 0)
    .map((item) => {
      nextFundIds.add(item.fundId);
      const existing = existingByFund.get(item.fundId);
      const ref = existing
        ? doc(db, 'allocations', existing.id)
        : doc(collection(db, 'allocations'));
      const allocation = {
        remittanceId: id,
        fundId: item.fundId,
        amount: Number(item.amount),
        source: values.sender,
        receivedAt: values.receivedAt,
      };
      existing
        ? batch.update(ref, { ...allocation, updatedAt: serverTimestamp() })
        : batch.set(ref, { ...allocation, createdAt: serverTimestamp() });
      return {
        id: ref.id,
        ...allocation,
        createdAt: existing?.createdAt || localNow(),
        updatedAt: localNow(),
      };
    });
  existingAllocations
    .filter(
      (item) => !nextFundIds.has(item.fundId) || existingByFund.get(item.fundId)?.id !== item.id,
    )
    .forEach((item) => batch.delete(doc(db, 'allocations', item.id)));
  queueWrite(batch.commit());
  return Promise.resolve({
    remittance: { id, ...values, updatedAt: localNow() },
    allocations: nextAllocations,
  });
}

export function removeRemittance(id, allocations = []) {
  const batch = writeBatch(db);
  allocations.forEach((item) => batch.delete(doc(db, 'allocations', item.id)));
  batch.delete(doc(db, 'remittances', id));
  queueWrite(batch.commit());
  return Promise.resolve(id);
}

export function addAllocation(values) {
  return dedupeMutation('add-allocation', values, () => {
    const ref = doc(collection(db, 'allocations'));
    queueWrite(setDoc(ref, { ...values, createdAt: serverTimestamp() }));
    return { id: ref.id, ...values, createdAt: localNow() };
  });
}
export function addCategory(uid, name, symbol = '◆') {
  return dedupeMutation('add-category', { uid, name, symbol }, () => {
    const ref = doc(collection(db, 'categories'));
    queueWrite(setDoc(ref, { userId: uid, name, symbol, createdAt: serverTimestamp() }));
    return { id: ref.id, userId: uid, name, symbol, createdAt: localNow() };
  });
}
export function removeCategory(uid, category) {
  if (category.system) {
    const id = `${uid}_${category.id}`;
    const hidden = {
      id,
      systemId: category.id,
      userId: uid,
      name: category.name,
      symbol: category.symbol,
      hidden: true,
      updatedAt: localNow(),
    };
    queueWrite(
      setDoc(doc(db, 'categories', id), {
        systemId: category.id,
        userId: uid,
        name: category.name,
        symbol: category.symbol,
        hidden: true,
        updatedAt: serverTimestamp(),
      }),
    );
    return Promise.resolve(hidden);
  }
  queueWrite(deleteDoc(doc(db, 'categories', category.id)));
  return Promise.resolve(null);
}

export async function addMember(fundId, email, role) {
  const profileSnapshot = await getDocs(
    query(collection(db, 'publicProfiles'), where('email', '==', email), limit(1)),
  );
  if (profileSnapshot.empty) throw new Error('No registered user found with that email.');
  const profile = profileSnapshot.docs[0];
  await setDoc(doc(db, 'fundMembers', `${fundId}_${profile.id}`), {
    fundId,
    userId: profile.id,
    displayName: profile.data().displayName,
    email: profile.data().email,
    role,
    createdAt: serverTimestamp(),
  });
}

export const updateMember = (id, role) => {
  queueWrite(updateDoc(doc(db, 'fundMembers', id), { role }));
  return Promise.resolve();
};
export const removeMember = (id) => {
  queueWrite(deleteDoc(doc(db, 'fundMembers', id)));
  return Promise.resolve();
};
