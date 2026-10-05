import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { browserTimeZone, getAccount, updateTimeZone, type Account } from '../lib/account';
import { AccountContext } from './account-context';

/**
 * Loads the current account once for the whole site and hands it to every
 * component that names the shelf (the hooks are in account-context.ts).
 * Until it has loaded, or when it cannot be (no backend behind the site),
 * the shelf is simply "My Stories"; nothing waits on it.
 *
 * It also tells the server the browser's time zone when the account has a
 * different one, so the words written today count for the writer's own
 * today (step 16). That happens once a visit at most, and a refusal changes
 * nothing: the days stay in the zone the account had.
 */
export function AccountProvider({ children }: { children: ReactNode }) {
  const [account, setAccountState] = useState<Account | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAccount()
      .then((loaded) => {
        if (cancelled) return;
        setAccountState(loaded);
        const zone = browserTimeZone();
        if (zone === null || zone === loaded.timeZone) return;
        updateTimeZone(zone)
          .then((saved) => {
            if (!cancelled) setAccountState(saved);
          })
          .catch(() => {
            // A zone the server does not know: the days stay where they were.
          });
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
