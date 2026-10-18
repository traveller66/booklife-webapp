import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { browserTimeZone, updateTimeZone, type Account } from '../lib/account';
import { SIGNED_OUT_EVENT } from '../lib/api';
import { forgetAllDrafts } from '../lib/drafts';
import { getSession } from '../lib/auth';
import { AccountContext, type SessionStatus } from './account-context';

/**
 * Asks once for the whole site who is signed in, and hands it to every
 * component that names the shelf or guards a page (the hooks are in
 * account-context.ts). Until it knows, or when it cannot (no backend behind
 * the site), the shelf is simply "My Stories" and no page is turned away.
 * When any request is answered 401, the API door says so and this forgets
 * the account, so a guarded page sends the writer to sign in.
 *
 * Once someone is signed in, it also tells the server the browser's time
 * zone when the account has a different one, so the words written today
 * count for the writer's own today (step 16). A refusal changes nothing.
 */
export function AccountProvider({ children }: { children: ReactNode }) {
  const [account, setAccountState] = useState<Account | null>(null);
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [ownerExists, setOwnerExists] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getSession()
      .then((session) => {
        if (cancelled) return;
        setOwnerExists(session.ownerExists);
        setAccountState(session.account);
        setStatus(session.account ? 'signed-in' : 'signed-out');
      })
      .catch(() => {
        // No backend to ask: the pages say the workshop is out of reach, and nothing is guarded.
        if (!cancelled) setStatus('unreachable');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // The zone follows whoever is signed in, once per account a visit.
  const accountId = account?.id;
  const accountZone = account?.timeZone;
  useEffect(() => {
    if (!accountId) return;
    const zone = browserTimeZone();
    if (zone === null || zone === accountZone) return;
    let cancelled = false;
    updateTimeZone(zone)
      .then((saved) => {
        if (!cancelled) setAccountState(saved);
      })
      .catch(() => {
        // A zone the server does not know: the days stay where they were.
      });
    return () => {
      cancelled = true;
    };
    // Only a new account is a reason to look again, not a new zone saved for this one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  const signedOut = useCallback(() => {
    // The session has ended: the drafts this browser kept were that writer's, and go too (step 33).
    forgetAllDrafts();
    setAccountState(null);
    setStatus('signed-out');
  }, []);

  useEffect(() => {
    window.addEventListener(SIGNED_OUT_EVENT, signedOut);
    return () => window.removeEventListener(SIGNED_OUT_EVENT, signedOut);
  }, [signedOut]);

  const setAccount = useCallback((saved: Account) => {
    setAccountState(saved);
    setStatus('signed-in');
    if (saved.isOwner) setOwnerExists(true);
  }, []);

  const value = useMemo(
    () => ({ account, status, ownerExists, setAccount, signedOut }),
    [account, status, ownerExists, setAccount, signedOut],
  );
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
