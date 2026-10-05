import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getAccount, type Account } from '../lib/account';
import { AccountContext } from './account-context';

/**
 * Loads the current account once for the whole site and hands it to every
 * component that names the shelf (the hooks are in account-context.ts).
 * Until it has loaded, or when it cannot be (no backend behind the site),
 * the shelf is simply "My Stories"; nothing waits on it.
 */
export function AccountProvider({ children }: { children: ReactNode }) {
  const [account, setAccountState] = useState<Account | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAccount()
      .then((loaded) => {
        if (!cancelled) setAccountState(loaded);
      })
      .catch(() => {
        // No account to show: the labels stay "My Stories", and the pages say the workshop is out of reach.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setAccount = useCallback((saved: Account) => setAccountState(saved), []);
  const value = useMemo(() => ({ account, setAccount }), [account, setAccount]);
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
