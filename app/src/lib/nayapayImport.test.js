import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { transaction } = vi.hoisted(() => ({
  transaction: { get: vi.fn(), set: vi.fn() },
}));
vi.mock('./firebaseDb', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...parts) => ({ path: parts.join('/'), id: parts.at(-1) }),
  serverTimestamp: () => 'server-time',
  runTransaction: (_db, callback) => callback(transaction),
}));
import { importNayaPayEntry } from './nayapayImport';

const notification = {
  id: 'a'.repeat(64),
  owner: 'user',
  fundId: 'main-book',
  amount: 500,
  timestamp: new Date('2026-12-07T10:00:00+05:00').getTime(),
  description: 'Reviewed details',
};

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true });
  transaction.get.mockReset().mockResolvedValue({ exists: () => false });
  transaction.set.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe('saving the bank notification type chosen during review', () => {
  it('writes corrected income to received money and allocates it to the selected fund', async () => {
    await importNayaPayEntry('user', { ...notification, type: 'income' });
    const writes = transaction.set.mock.calls;
    expect(writes[0][0].path).toBe(`remittances/nayapay_${notification.id}`);
    expect(writes[0][1]).toMatchObject({ sender: 'Reviewed details', totalAmount: 500 });
    expect(writes[1][0].path).toBe(`allocations/nayapay_${notification.id}`);
    expect(writes[1][1]).toMatchObject({ fundId: 'main-book', amount: 500 });
    expect(writes[2][1]).toMatchObject({ type: 'income' });
  });

  it('writes corrected expenses only to spent money, without an income allocation', async () => {
    await importNayaPayEntry('user', { ...notification, type: 'expense' });
    const writes = transaction.set.mock.calls;
    expect(writes).toHaveLength(2);
    expect(writes[0][0].path).toBe(`transactions/nayapay_${notification.id}`);
    expect(writes[0][1]).toMatchObject({
      type: 'expense',
      description: 'Reviewed details',
      amount: 500,
    });
    expect(writes[1][1]).toMatchObject({ type: 'expense' });
  });

  it('does not duplicate a previously saved notification even if its type changes on retry', async () => {
    transaction.get.mockResolvedValue({ exists: () => true });
    expect(await importNayaPayEntry('user', { ...notification, type: 'income' })).toBe(false);
    expect(transaction.set).not.toHaveBeenCalled();
  });
});
