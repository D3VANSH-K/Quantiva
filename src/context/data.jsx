import { createContext, use, useCallback, useEffect, useMemo, useState } from 'react';

import { api, setRequestShop } from '../lib/api';
import { moneyIn } from '../lib/format';

const DataContext = createContext(null);
const REMEMBERED_SHOP = 'quantiva-shop';

const answers = new Map();

function ask(key, path) {
  if (!answers.has(key)) {
    const entry = { value: undefined };
    entry.promise = api.get(path).then(
      (value) => {
        entry.value = value;
        return value;
      },
      (error) => {
        answers.delete(key);
        throw error;
      },
    );
    answers.set(key, entry);
  }
  return answers.get(key);
}

/** Who is signed in, which shop is open, Drive sync, and cache invalidation. */
export function DataProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const [shops, setShops] = useState(null);
  const [shopId, setShopId] = useState(() => localStorage.getItem(REMEMBERED_SHOP) || '');
  const [version, setVersion] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [overviewBy, setOverviewBy] = useState('week');
  const [overviewRange, setOverviewRange] = useState({ start: '', end: '' });
  const [demoRole, setDemoRole] = useState('admin');

  useEffect(() => {
    api.get('/auth/me').then(setUser, () => setUser(null));
    const signedOut = () => setUser(null);
    window.addEventListener('quantiva:signed-out', signedOut);
    return () => window.removeEventListener('quantiva:signed-out', signedOut);
  }, []);

  useEffect(() => {
    if (user) api.get('/shops').then(setShops, () => setShops([]));
    else setShops(null);
  }, [user, version]);

  const shop = shops?.find((s) => s.id === shopId) ?? shops?.[0] ?? null;
  setRequestShop(shop?.id ?? null);

  const refresh = useCallback(() => {
    answers.clear();
    setVersion((v) => v + 1);
  }, []);

  const syncNow = useCallback(async () => {
    if (!shop?.drive_connected || syncing) return null;
    setSyncing(true);
    try {
      const res = await api.post('/shops/sync');
      if (res?.added > 0) refresh();
      return res;
    } finally {
      setSyncing(false);
    }
  }, [shop?.drive_connected, syncing, refresh]);

  // Gently poll Google Drive every 45s when viewing a Drive-backed shop
  useEffect(() => {
    if (!shop?.drive_connected) return undefined;
    const timer = setInterval(() => {
      syncNow().catch(() => {});
    }, 45_000);
    return () => clearInterval(timer);
  }, [shop?.drive_connected, syncNow]);

  const chooseShop = useCallback(
    (id) => {
      try {
        localStorage.setItem(REMEMBERED_SHOP, String(id));
      } catch {
        // ignore
      }
      setShopId(String(id));
      refresh();
    },
    [refresh],
  );

  const signOut = useCallback(async () => {
    await api.post('/auth/sign-out').catch(() => {});
    answers.clear();
    setShops(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => {
      const effectiveRole =
        user?.provider === 'demo' || shop?.is_sample ? demoRole : user?.role || 'staff';
      return {
        user,
        setUser,
        signOut,
        shops,
        shop,
        chooseShop,
        version,
        refresh,
        syncNow,
        syncing,
        overviewBy,
        setOverviewBy,
        overviewRange,
        setOverviewRange,
        demoRole,
        setDemoRole,
        effectiveRole,
        isManager: effectiveRole === 'manager' || effectiveRole === 'admin',
        isAdmin: effectiveRole === 'admin',
        money: moneyIn(shop?.currency ?? 'INR'),
      };
    },
    [user, signOut, shops, shop, chooseShop, version, refresh, syncNow, syncing, overviewBy, overviewRange, demoRole],
  );
  return <DataContext value={value}>{children}</DataContext>;
}

export const useApp = () => use(DataContext);

export function useData(path) {
  const { shop, version } = useApp();
  const key = `${shop?.id} ${version} ${path}`;
  const [state, setState] = useState({ key: null, data: undefined, error: null });

  useEffect(() => {
    if (!path) return undefined;
    let wanted = true;
    ask(key, path).promise.then(
      (data) => wanted && setState({ key, data, error: null }),
      (error) => wanted && setState((old) => ({ ...old, key, error })),
    );
    return () => {
      wanted = false;
    };
  }, [key, path]);

  return {
    data: state.key === key ? state.data : (answers.get(key)?.value ?? state.data),
    error: state.key === key ? state.error : null,
    loading: Boolean(path) && state.key !== key,
  };
}
