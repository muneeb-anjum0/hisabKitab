import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './auth';
import { DataContext } from './data';
import * as api from '../services/dataService';
import { fundDeletionAssessment, patchFund } from '../lib/calculations';
import { readLedgerCacheEntry, writeLedgerCache } from '../lib/ledgerCache';
import { localISO } from '../lib/dates';
import { applyThemePreference, readThemePreference } from '../lib/themePreference';

const EMPTY_DATA = {
  funds: [],
  memberships: [],
  remittances: [],
  allocations: [],
  transactions: [],
  categories: [],
  recurringRules: [],
  spendingLimitPercent: 70,
  darkMode: false,
  fundsEnabled: true,
};
const SYSTEM_CATEGORIES = [
  ['food', 'Food', '●'],
  ['transport', 'Transport', '➜'],
  ['bills', 'Bills', '⚡'],
  ['other', 'Other', '◆'],
].map(([id, name, symbol]) => ({ id, name, symbol, system: true }));
const NATIVE_REFRESH_TTL = 3 * 60 * 1000;
const upsert = (items, item, prepend = false) => {
  const existing = items.findIndex((candidate) => candidate.id === item.id);
  if (existing < 0) return prepend ? [item, ...items] : [...items, item];
  return items.map((candidate, index) =>
    index === existing ? { ...candidate, ...item } : candidate,
  );
};
const upsertMany = (items, additions, prepend = false) =>
  additions.reduce((current, item) => upsert(current, item, prepend), items);
function withTimeout(operation) {
  return Promise.race([
    operation,
    new Promise((_, reject) =>
      window.setTimeout(
        () =>
          reject(
            new Error(
              'Firestore did not respond. Confirm that the database exists and its rules are deployed.',
            ),
          ),
        12000,
      ),
    ),
  ]);
}

export function DataProvider({ children }) {
  const { user, configured } = useAuth();
  const [data, setData] = useState(EMPTY_DATA);
  const [loading, setLoading] = useState(false);
  const [loadedUserId, setLoadedUserId] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const loadedUserIdRef = useRef(null);
  const reorderQueue = useRef(Promise.resolve());
  const reorderVersion = useRef(0);
  const refreshInFlight = useRef(null);
  const refreshInterval = useRef(NATIVE_REFRESH_TTL);
  const remoteSyncedAt = useRef(0);
  const lastRecurringCheck = useRef('');
  const importingNayaPay = useRef(false);
  const nayaPayErrorShownAt = useRef(0);

  const refresh = useCallback(
    async (options = {}) => {
      const forceServer = options === true || options?.forceServer === true;
      if (!configured || !user) {
        setData(EMPTY_DATA);
        setLoading(false);
        setLoadedUserId(null);
        loadedUserIdRef.current = null;
        remoteSyncedAt.current = 0;
        lastRecurringCheck.current = '';
        return;
      }
      const native = window.Capacitor?.isNativePlatform?.() === true;
      const today = localISO();
      if (
        !forceServer &&
        native &&
        loadedUserIdRef.current === user.uid &&
        lastRecurringCheck.current === today &&
        Date.now() - remoteSyncedAt.current < refreshInterval.current
      )
        return;
      const cacheEntry =
        loadedUserIdRef.current === user.uid ? null : readLedgerCacheEntry(user.uid);
      const cached = cacheEntry?.data;
      remoteSyncedAt.current = Math.max(
        remoteSyncedAt.current,
        Number(cacheEntry?.remoteSyncedAt) || 0,
      );
      if (loadedUserIdRef.current !== user.uid && cached) {
        setData({
          ...cached,
          darkMode: cached.darkMode ?? readThemePreference(user.uid),
        });
        setLoadedUserId(user.uid);
        loadedUserIdRef.current = user.uid;
        setLoading(false);
      }
      if (!navigator.onLine) {
        setLoadedUserId(user.uid);
        loadedUserIdRef.current = user.uid;
        setLoading(false);
        return;
      }
      if (
        !forceServer &&
        native &&
        cached &&
        Date.now() - remoteSyncedAt.current < NATIVE_REFRESH_TTL &&
        (!cached.recurringRules?.length || localISO(new Date(remoteSyncedAt.current)) === today)
      ) {
        lastRecurringCheck.current = today;
        return;
      }
      if (!cached && loadedUserIdRef.current !== user.uid) setLoading(true);
      if (refreshInFlight.current) return refreshInFlight.current;
      const request = withTimeout(api.loadUserData(user.uid));
      refreshInFlight.current = request;
      try {
        let freshData = await request;
        if (lastRecurringCheck.current !== today && freshData.recurringRules?.length) {
          lastRecurringCheck.current = today;
          try {
            const created = await api.processDueRecurring(
              user.uid,
              freshData.recurringRules,
              today,
              freshData,
            );
            if (created) freshData = await api.loadUserData(user.uid);
          } catch (recurringError) {
            console.error('Recurring entries could not be recorded:', recurringError);
            setToast({
              type: 'error',
              message: 'RECURRING ENTRIES NEED ATTENTION.',
            });
          }
        }
        lastRecurringCheck.current = today;
        refreshInterval.current = freshData.funds.some((fund) => fund.type === 'shared')
          ? NATIVE_REFRESH_TTL
          : 10 * 60 * 1000;
        remoteSyncedAt.current = Date.now();
        setData(freshData);
        setError('');
      } catch (loadError) {
        console.error(loadError);
        setError(loadError.message || 'Could not load your ledger.');
      } finally {
        if (refreshInFlight.current === request) refreshInFlight.current = null;
        setLoadedUserId(user.uid);
        loadedUserIdRef.current = user.uid;
        setLoading(false);
      }
    },
    [configured, user],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    if (!user || loadedUserId !== user.uid) return;
    applyThemePreference(user.uid, data.darkMode ?? readThemePreference(user.uid));
  }, [data.darkMode, loadedUserId, user]);
  useEffect(() => {
    if (!user || loadedUserId !== user.uid) return undefined;
    const save = () => writeLedgerCache(user.uid, data, remoteSyncedAt.current);
    if ('requestIdleCallback' in window) {
      const task = window.requestIdleCallback(save, { timeout: 1000 });
      return () => window.cancelIdleCallback(task);
    }
    const timer = window.setTimeout(save, 250);
    return () => window.clearTimeout(timer);
  }, [data, loadedUserId, user]);
  useEffect(() => {
    const reconnect = () => {
      if (!navigator.onLine) return;
      api
        .finishQueuedWrites()
        .catch(() => {})
        .finally(() => void refresh({ forceServer: true }));
    };
    const syncError = (event) => {
      setToast({
        type: 'error',
        message: event.detail?.message || 'A QUEUED CHANGE NEEDS ATTENTION.',
      });
    };
    window.addEventListener('online', reconnect);
    window.addEventListener('hk-sync-error', syncError);
    return () => {
      window.removeEventListener('online', reconnect);
      window.removeEventListener('hk-sync-error', syncError);
    };
  }, [refresh]);
  useEffect(() => {
    if (!window.Capacitor?.isNativePlatform?.()) return undefined;
    const resume = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', resume);
    return () => document.removeEventListener('visibilitychange', resume);
  }, [refresh]);
  useEffect(() => {
    if (!user || loadedUserId !== user.uid) return;
    void import('../lib/reminders').then(({ syncRecurringReminders }) =>
      syncRecurringReminders(data.recurringRules || []).catch(console.warn),
    );
  }, [data.recurringRules, loadedUserId, user]);
  useEffect(() => {
    if (!user || loadedUserId !== user.uid || !window.Capacitor?.isNativePlatform?.())
      return undefined;
    let cancelled = false;
    const process = async () => {
      if (
        cancelled ||
        importingNayaPay.current ||
        !navigator.onLine ||
        document.visibilityState !== 'visible'
      )
        return;
      importingNayaPay.current = true;
      try {
        const { NayaPayImport, importNayaPayEntry } = await import('../lib/nayapayImport');
        const status = await NayaPayImport.status();
        if (status.enabled && status.owner !== user.uid) await NayaPayImport.disable();
        const { entries } = await NayaPayImport.pending({ owner: user.uid });
        let processed = false;
        for (const entry of entries) {
          if (cancelled) break;
          const allowed =
            data.funds.some((fund) => fund.id === entry.fundId && !fund.archived) &&
            data.memberships.some(
              (membership) =>
                membership.userId === user.uid &&
                membership.fundId === entry.fundId &&
                ['owner', 'editor'].includes(membership.role),
            );
          if (!allowed) {
            setToast({ type: 'error', message: 'RESTORE THE FUND TO IMPORT NAYAPAY ENTRIES.' });
            break;
          }
          await importNayaPayEntry(user.uid, entry);
          await NayaPayImport.acknowledge({ owner: user.uid, id: entry.id });
          processed = true;
        }
        if (processed && loadedUserIdRef.current === user.uid) {
          await refresh({ forceServer: true });
          setToast({ type: 'success', message: 'NAYAPAY ENTRIES ADDED.' });
        }
      } catch (error) {
        if (!cancelled) {
          console.warn('NayaPay import will retry:', error.message);
          if (Date.now() - nayaPayErrorShownAt.current > 300000) {
            nayaPayErrorShownAt.current = Date.now();
            setToast({
              type: 'error',
              message: 'NAYAPAY IMPORT PENDING. CHECK CONNECTION AND FUND.',
            });
          }
        }
      } finally {
        importingNayaPay.current = false;
      }
    };
    void process();
    const interval = window.setInterval(process, 15000);
    document.addEventListener('visibilitychange', process);
    window.addEventListener('online', process);
    window.addEventListener('hk-nayapay-changed', process);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', process);
      window.removeEventListener('online', process);
      window.removeEventListener('hk-nayapay-changed', process);
    };
  }, [user, loadedUserId, data.funds, data.memberships, refresh]);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const write = async (operation, apply, message) => {
    setError('');
    try {
      const result = await operation();
      setData((current) => apply(current, result));
      setToast({
        type: 'success',
        message: navigator.onLine ? message : 'SAVED OFFLINE. QUEUED FOR SYNC.',
      });
      return result;
    } catch (writeError) {
      console.error(writeError);
      setToast({
        type: 'error',
        message: writeError.message || "COULDN'T SAVE THAT.",
      });
      throw writeError;
    }
  };

  const categories = useMemo(() => {
    const customIds = new Set(data.categories.map((item) => item.systemId || item.id));
    return [
      ...SYSTEM_CATEGORIES.filter((item) => !customIds.has(item.id)),
      ...data.categories.filter((item) => !item.hidden),
    ];
  }, [data.categories]);

  const value = {
    ...data,
    categories,
    loading: loading || Boolean(user && loadedUserId !== user.uid),
    error,
    toast,
    setToast,
    refresh,
    updateSpendingLimit: (percent) =>
      write(
        () => api.updateSpendingLimit(user.uid, percent),
        (current, result) => ({ ...current, spendingLimitPercent: result }),
        'SPENDING PLAN SAVED.',
      ),
    updateDarkMode: (enabled) =>
      write(
        () => api.updateDarkMode(user.uid, enabled),
        (current, result) => ({ ...current, darkMode: result }),
        'APPEARANCE SAVED.',
      ),
    createFund: (values) => {
      const sortOrder =
        Math.max(
          -1,
          ...data.funds
            .filter((fund) => !fund.archived)
            .map((fund) => (Number.isFinite(fund.sortOrder) ? fund.sortOrder : -1)),
        ) + 1;
      const orderedValues = { ...values, sortOrder };
      return write(
        () => api.createFund(user.uid, orderedValues),
        (current, result) => ({
          ...current,
          funds: upsert(current.funds, result.fund),
          memberships: upsert(current.memberships, result.membership),
        }),
        'NEW FUND. STAMPED IN.',
      );
    },
    updateFund: (id, values) =>
      write(
        () => api.updateFund(id, values),
        (current, result) => ({
          ...current,
          funds: patchFund(current.funds, id, result),
        }),
        'CHANGES SAVED.',
      ),
    reorderFunds: async (ids) => {
      const previousFunds = data.funds;
      const previousOrders = new Map(previousFunds.map((fund) => [fund.id, fund.sortOrder]));
      const version = ++reorderVersion.current;
      const applyOrder = (funds) =>
        funds.map((fund) => {
          const sortOrder = ids.indexOf(fund.id);
          return sortOrder < 0 ? fund : { ...fund, sortOrder };
        });
      setData((current) => ({ ...current, funds: applyOrder(current.funds) }));
      try {
        const save = reorderQueue.current.then(() => api.reorderFunds(ids, previousFunds));
        reorderQueue.current = save.catch(() => {});
        await save;
        if (version === reorderVersion.current)
          setToast({ type: 'success', message: 'FUND ORDER SAVED.' });
      } catch (writeError) {
        console.error(writeError);
        if (version === reorderVersion.current) {
          setData((current) => ({
            ...current,
            funds: current.funds.map((fund) =>
              previousOrders.has(fund.id)
                ? { ...fund, sortOrder: previousOrders.get(fund.id) }
                : fund,
            ),
          }));
          setToast({
            type: 'error',
            message: "COULDN'T SAVE FUND ORDER. YOUR PREVIOUS ORDER WAS RESTORED.",
          });
        }
        throw writeError;
      }
    },
    removeFund: (id) => {
      if (!fundDeletionAssessment(id, data).empty)
        return Promise.reject(new Error('This Fund has history. Archive it instead.'));
      return write(
        () => api.removeEmptyFund(id, user.uid),
        (current) => ({
          ...current,
          funds: current.funds.filter((item) => item.id !== id),
          memberships: current.memberships.filter((item) => item.fundId !== id),
        }),
        'EMPTY FUND DELETED.',
      );
    },
    addTransaction: (values) =>
      write(
        () => api.addTransaction(user.uid, values),
        (current, result) => ({
          ...current,
          transactions: upsert(current.transactions, result, true),
        }),
        'SPENT. SAVED.',
      ),
    updateTransaction: (id, values) =>
      write(
        () => api.updateTransaction(id, values),
        (current, result) => ({
          ...current,
          transactions: current.transactions.map((item) =>
            item.id === id ? { ...item, ...result } : item,
          ),
        }),
        'CHANGES SAVED.',
      ),
    removeTransaction: (id) =>
      write(
        () => api.removeTransaction(id),
        (current) => ({
          ...current,
          transactions: current.transactions.filter((item) => item.id !== id),
        }),
        'EXPENSE DELETED.',
      ),
    removeTransfer: (transaction) =>
      write(
        () => api.removeTransfer(transaction),
        (current, result) => {
          const ids = new Set(result.ids);
          return {
            ...current,
            transactions: current.transactions.filter(
              (item) => !ids.has(item.id) && (!result.linkId || item.linkId !== result.linkId),
            ),
          };
        },
        'TRANSFER REVERSED. BOTH SIDES AND ITS MONEY LOT ARE GONE.',
      ),
    createRemittance: (values, allocations) =>
      write(
        () => api.createRemittance(user.uid, values, allocations),
        (current, result) => ({
          ...current,
          remittances: upsert(current.remittances, result.remittance, true),
          allocations: upsertMany(current.allocations, result.allocations),
        }),
        'KA-CHING. MONEY ADDED.',
      ),
    updateRemittance: (id, values, allocations) => {
      const existing = data.allocations.filter((item) => item.remittanceId === id);
      return write(
        () => api.updateRemittance(id, values, allocations, existing),
        (current, result) => ({
          ...current,
          remittances: current.remittances.map((item) =>
            item.id === id ? { ...item, ...result.remittance } : item,
          ),
          allocations: [
            ...current.allocations.filter((item) => item.remittanceId !== id),
            ...result.allocations,
          ],
        }),
        'MONEY RECEIPT UPDATED.',
      );
    },
    removeRemittance: (id) => {
      const linked = data.allocations.filter((item) => item.remittanceId === id);
      return write(
        () => api.removeRemittance(id, linked),
        (current) => ({
          ...current,
          remittances: current.remittances.filter((item) => item.id !== id),
          allocations: current.allocations.filter((item) => item.remittanceId !== id),
        }),
        'MONEY AND FUND ALLOCATION DELETED.',
      );
    },
    createTransfer: (values) =>
      write(
        () =>
          api.createTransfer(
            user.uid,
            values.fromId,
            values.toId,
            values.amount,
            values.date,
            values.note,
            values.lotUsages,
            values.sourceFundName,
          ),
        (current, result) => ({
          ...current,
          transactions: upsertMany(current.transactions, result, true),
        }),
        'TRANSFER COMPLETE.',
      ),
    allocate: (values) => {
      const remittance = data.remittances.find((item) => item.id === values.remittanceId);
      const enriched = {
        ...values,
        source: remittance?.sender || 'Money received',
        receivedAt: remittance?.receivedAt || '',
      };
      return write(
        () => api.addAllocation(enriched),
        (current, result) => ({
          ...current,
          allocations: upsert(current.allocations, result),
        }),
        'MONEY LOT CREATED.',
      );
    },
    addCategory: (name) =>
      write(
        () => api.addCategory(user.uid, name),
        (current, result) => ({
          ...current,
          categories: upsert(current.categories, result),
        }),
        'CATEGORY ADDED.',
      ),
    removeCategory: (category) =>
      write(
        () => api.removeCategory(user.uid, category),
        (current, hidden) => ({
          ...current,
          categories: hidden
            ? [...current.categories.filter((item) => item.id !== category.id), hidden]
            : current.categories.filter((item) => item.id !== category.id),
        }),
        'CATEGORY DELETED.',
      ),
    createRecurringRule: async (values) => {
      const result = await api.createRecurringRule(user.uid, values);
      setData((current) => ({
        ...current,
        recurringRules: [...(current.recurringRules || []), result],
      }));
      lastRecurringCheck.current = '';
      await refresh({ forceServer: true });
    },
    updateRecurringRule: async (id, values) => {
      await api.updateRecurringRule(id, values);
      setData((current) => ({
        ...current,
        recurringRules: current.recurringRules.map((item) =>
          item.id === id ? { ...item, ...values } : item,
        ),
      }));
      if (values.active) {
        lastRecurringCheck.current = '';
        await refresh({ forceServer: true });
      }
    },
    removeRecurringRule: async (id) => {
      await api.removeRecurringRule(id);
      setData((current) => ({
        ...current,
        recurringRules: current.recurringRules.filter((item) => item.id !== id),
      }));
    },
    addMember: async (fundId, email, role) => {
      await api.addMember(fundId, email, role);
      await refresh({ forceServer: true });
      setToast({ type: 'success', message: 'MEMBER ADDED.' });
    },
    updateMember: async (id, role) => {
      await api.updateMember(id, role);
      setData((current) => ({
        ...current,
        memberships: current.memberships.map((item) => (item.id === id ? { ...item, role } : item)),
      }));
    },
    removeMember: async (id) => {
      await api.removeMember(id);
      setData((current) => ({
        ...current,
        memberships: current.memberships.filter((item) => item.id !== id),
      }));
    },
  };
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
