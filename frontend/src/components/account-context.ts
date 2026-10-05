import { createContext, useCallback, useContext } from 'react';
import type { Tool } from '../content/site';
import { storiesTitle, type Account } from '../lib/account';

/**
 * Who the workshop belongs to, for every component that names the shelf.
 * The provider that fills this lives in AccountProvider.tsx; the hooks live
 * here so that file exports only a component (React's fast refresh needs
 * that). Outside a provider the hooks say "My Stories", which is also what
 * they say until the account has loaded.
 */
export interface AccountState {
  /** The account, or null while loading or when the backend is away. */
  account: Account | null;
  /** The account as just saved (the name form), so every label follows. */
  setAccount: (account: Account) => void;
}

export const AccountContext = createContext<AccountState>({ account: null, setAccount: () => {} });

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
