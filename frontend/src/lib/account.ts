import { api } from './api';
import { titleCase } from './text';

/**
 * The current account, as functions: who the workshop belongs to, and the
 * name the shelf is called by. Phase 2 has one account (the seeded local
 * writer); sign-in later changes which account this is, not these calls.
 */

export interface Account {
  id: string;
  displayName: string;
  createdAt: string;
  updatedAt: string;
}

export const DISPLAY_NAME_MAX = 80;

/** The name V1 seeded; while it stands, the shelf is still "My Stories". */
export const DEFAULT_DISPLAY_NAME = 'Local writer';

export function getAccount(): Promise<Account> {
  return api<{ account: Account }>('/api/account').then((data) => data.account);
}

export function updateAccount(displayName: string): Promise<Account> {
  return api<{ account: Account }>('/api/account', { method: 'PATCH', body: { displayName } }).then(
    (data) => data.account,
  );
}

/* ------------------------------------------------------------------ pure helpers */

/** True while the writer has not given a name of their own. */
export function isDefaultName(displayName: string): boolean {
  return displayName.trim() === '' || displayName.trim().toLowerCase() === DEFAULT_DISPLAY_NAME.toLowerCase();
}

/** "Natahlia’s", "James’": the name as an owner. */
export function possessive(name: string): string {
  const trimmed = name.trim();
  if (trimmed === '') return '';
  return /[sS]$/.test(trimmed) ? `${trimmed}’` : `${trimmed}’s`;
}

/**
 * What the shelf is called: "Natahlia’s Stories" once the writer has a
 * name, "My Stories" until then (and while the account has not loaded).
 */
export function storiesTitle(displayName: string | null | undefined, fallback = 'My Stories'): string {
  if (displayName == null || isDefaultName(displayName)) return fallback;
  return titleCase(`${possessive(displayName)} Stories`);
}
