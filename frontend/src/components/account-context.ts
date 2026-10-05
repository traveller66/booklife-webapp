import { createContext, useCallback, useContext } from 'react';
import type { Tool } from '../content/site';
import { storiesTitle, type Account } from '../lib/account';

/**
 * Who is signed in, for every component that names the shelf, guards a
 * page, or shows Sign In or Sign Out. The provider that fills this lives in
 * AccountProvider.tsx; the hooks live here so that file exports only a
 * component (React's fast refresh needs that). Outside a provider no one is
 * known, and the hooks say "My Stories".
 */

/**
 * `loading` until the session is known; `unreachable` when no backend
 * answered (the pages then say so themselves, and nothing is guarded).
 */
export type SessionStatus = 'loading' | 'signed-in' | 'signed-out' | 'unreachable';

export interface AccountState {
  /** The account signed in, or null. */
  account: Account | null;
  status: SessionStatus;
  /** Whether the workshop has been claimed; until it has, Sign In offers to set it up. */
  ownerExists: boolean;
  /** The account as just saved (the name form) or just signed in, so every label follows. */
  setAccount: (account: Account) => void;
  /** No one is signed in any more: after signing out, or when the API said so. */
  signedOut: () => void;
}

export const AccountContext = createContext<AccountState>({
  account: null,
  status: 'loading',
  ownerExists: true,
  setAccount: () => {},
  signedOut: () => {},
});

export function useAccount(): AccountState {
  return useContext(AccountContext);
}

/** "Natahlia’s Stories" once the writer has a name; "My Stories" until then. */
export function useStoriesTitle(): string {
  const { account } = useAccount();
  return storiesTitle(account?.displayName);
}

/** A tool's name as the menus show it: My Stories becomes the writer's own. */
export function useToolName(): (tool: Pick<Tool, 'slug' | 'name'>) => string {
  const title = useStoriesTitle();
  return useCallback((tool) => (tool.slug === 'stories' ? title : tool.name), [title]);
}
