import { after, before, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

let environment;
before(async () => {
  environment = await initializeTestEnvironment({
    projectId: 'demo-hisabkitab',
    firestore: {
      rules: readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8'),
    },
  });
  await environment.withSecurityRulesDisabled(async (context) => {
    const database = context.firestore();
    await setDoc(doc(database, 'funds', 'alice-fund'), {
      ownerId: 'alice',
      name: 'House',
      type: 'personal',
      accent: 'red',
      archived: false,
    });
    await setDoc(doc(database, 'fundMembers', 'alice-fund_alice'), {
      fundId: 'alice-fund',
      userId: 'alice',
      role: 'owner',
    });
    await setDoc(doc(database, 'fundMembers', 'alice-fund_bob'), {
      fundId: 'alice-fund',
      userId: 'bob',
      role: 'viewer',
    });
    await setDoc(doc(database, 'categories', 'alice-category'), {
      userId: 'alice',
      name: 'Bills',
      symbol: '◆',
    });
  });
});
after(async () => environment?.cleanup());

test('account data is visible only to its owner', async () => {
  const alice = environment.authenticatedContext('alice').firestore();
  const bob = environment.authenticatedContext('bob').firestore();
  await assertSucceeds(getDoc(doc(alice, 'categories', 'alice-category')));
  await assertFails(getDoc(doc(bob, 'categories', 'alice-category')));
});

test('members can read a fund, but viewers cannot edit it', async () => {
  const bob = environment.authenticatedContext('bob').firestore();
  await assertSucceeds(getDoc(doc(bob, 'funds', 'alice-fund')));
  await assertFails(
    setDoc(doc(bob, 'transactions', 'viewer-expense'), {
      type: 'expense',
      fundId: 'alice-fund',
      userId: 'bob',
      amount: 200,
      description: 'Lunch',
      note: '',
      date: '2026-11-27',
      categoryId: 'food',
    }),
  );
});

test('fund owners can record expenses but strangers cannot read the fund', async () => {
  const alice = environment.authenticatedContext('alice').firestore();
  const stranger = environment.authenticatedContext('stranger').firestore();
  await assertSucceeds(
    setDoc(doc(alice, 'transactions', 'owner-expense'), {
      type: 'expense',
      fundId: 'alice-fund',
      userId: 'alice',
      amount: 200,
      description: 'Lunch',
      note: '',
      date: '2026-11-27',
      categoryId: 'food',
    }),
  );
  await assertFails(getDoc(doc(stranger, 'funds', 'alice-fund')));
});

test('only an editor can create a recurring rule for a fund', async () => {
  const alice = environment.authenticatedContext('alice').firestore();
  const bob = environment.authenticatedContext('bob').firestore();
  const fields = {
    ownerId: 'alice',
    fundId: 'alice-fund',
    type: 'expense',
    amount: 500,
    description: 'Rent',
    startDate: '2026-11-01',
    day: 12,
    active: true,
  };
  await assertSucceeds(setDoc(doc(alice, 'recurringRules', 'rent'), fields));
  await assertFails(setDoc(doc(bob, 'recurringRules', 'fake'), { ...fields, ownerId: 'bob' }));
  await assertFails(updateDoc(doc(bob, 'recurringRules', 'rent'), { amount: 1 }));
  await assertSucceeds(updateDoc(doc(alice, 'recurringRules', 'rent'), { active: false }));
});

test('only a fund owner can set a monthly spending limit', async () => {
  const alice = environment.authenticatedContext('alice').firestore();
  const bob = environment.authenticatedContext('bob').firestore();
  await assertFails(updateDoc(doc(bob, 'funds', 'alice-fund'), { monthlyBudget: 1 }));
  await assertSucceeds(updateDoc(doc(alice, 'funds', 'alice-fund'), { monthlyBudget: 1000 }));
  await assertSucceeds(updateDoc(doc(alice, 'funds', 'alice-fund'), { goalAmount: 50000 }));
  await assertFails(updateDoc(doc(alice, 'funds', 'alice-fund'), { goalAmount: -1 }));
  await assertFails(updateDoc(doc(bob, 'funds', 'alice-fund'), { goalAmount: 1 }));
});

test('a spending plan belongs to its account and stays within 1–100%', async () => {
  const alice = environment
    .authenticatedContext('alice', { email: 'alice@example.com' })
    .firestore();
  const bob = environment.authenticatedContext('bob', { email: 'bob@example.com' }).firestore();
  await assertSucceeds(
    setDoc(doc(alice, 'users', 'alice'), {
      email: 'alice@example.com',
      spendingLimitPercent: 70,
    }),
  );
  await assertSucceeds(updateDoc(doc(alice, 'users', 'alice'), { spendingLimitPercent: 60 }));
  await assertSucceeds(updateDoc(doc(alice, 'users', 'alice'), { darkMode: true }));
  await assertFails(updateDoc(doc(alice, 'users', 'alice'), { darkMode: 'yes' }));
  await assertFails(updateDoc(doc(alice, 'users', 'alice'), { spendingLimitPercent: 120 }));
  await assertFails(updateDoc(doc(bob, 'users', 'alice'), { spendingLimitPercent: 1 }));
  await assertFails(updateDoc(doc(bob, 'users', 'alice'), { darkMode: false }));
});

test('an account owner can restore a Fund and its first money lot', async () => {
  const charlie = environment.authenticatedContext('charlie').firestore();
  const batch = writeBatch(charlie);
  batch.set(doc(charlie, 'funds', 'restored-fund'), {
    ownerId: 'charlie',
    name: 'Restored',
    type: 'personal',
    accent: 'red',
    archived: false,
  });
  batch.set(doc(charlie, 'fundMembers', 'restored-fund_charlie'), {
    fundId: 'restored-fund',
    userId: 'charlie',
    role: 'owner',
  });
  await assertSucceeds(batch.commit());
  const moneyBatch = writeBatch(charlie);
  moneyBatch.set(doc(charlie, 'remittances', 'restored-income'), {
    ownerId: 'charlie',
    totalAmount: 1000,
    sender: 'Salary',
    note: '',
    receivedAt: '2026-11-27',
    currency: 'PKR',
  });
  moneyBatch.set(doc(charlie, 'allocations', 'restored-lot'), {
    remittanceId: 'restored-income',
    fundId: 'restored-fund',
    amount: 1000,
    source: 'Salary',
    receivedAt: '2026-11-27',
  });
  await assertSucceeds(moneyBatch.commit());
});

test('NayaPay import markers are account-private, immutable and require fund edit access', async () => {
  const alice = environment.authenticatedContext('alice').firestore();
  const bob = environment.authenticatedContext('bob').firestore();
  const id = 'a'.repeat(64);
  const marker = doc(alice, 'users', 'alice', 'nayapayImports', id);
  const entry = { fundId: 'alice-fund', type: 'expense', createdAt: new Date() };
  await assertSucceeds(setDoc(marker, entry));
  await assertSucceeds(getDoc(marker));
  await assertFails(getDoc(doc(bob, 'users', 'alice', 'nayapayImports', id)));
  await assertFails(updateDoc(marker, { type: 'income' }));
  await assertFails(setDoc(doc(bob, 'users', 'bob', 'nayapayImports', 'b'.repeat(64)), entry));
  await assertFails(setDoc(doc(alice, 'users', 'alice', 'nayapayImports', 'invalid-id'), entry));
});

test('NayaPay income and its allocation can be imported atomically', async () => {
  const alice = environment.authenticatedContext('alice').firestore();
  const id = 'c'.repeat(64);
  const batch = writeBatch(alice);
  const remittanceId = `nayapay_${id}`;
  batch.set(doc(alice, 'users', 'alice', 'nayapayImports', id), {
    fundId: 'alice-fund',
    type: 'income',
    createdAt: new Date(),
  });
  batch.set(doc(alice, 'remittances', remittanceId), {
    ownerId: 'alice',
    sender: 'Example',
    totalAmount: 500,
    receivedAt: '2026-11-29',
    currency: 'PKR',
    note: 'Automatically logged from NayaPay.',
  });
  batch.set(doc(alice, 'allocations', remittanceId), {
    fundId: 'alice-fund',
    remittanceId,
    amount: 500,
    source: 'Example',
    receivedAt: '2026-11-29',
  });
  await assertSucceeds(batch.commit());
});
