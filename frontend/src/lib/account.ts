import { api } from './api';
import { titleCase } from './text';

/**
 * The current account, as functions: who the workshop belongs to, the
 * name the shelf is called by, and the time zone the writer's days are
 * counted in. The account is whoever signed in (step 23); these calls
 * change only their own account.
 */

export interface Account {
  id: string;
  displayName: string;
  /** Where the writer's days begin and end ('Europe/London'); 'UTC' until the browser has said. */
  timeZone: string;
  /** What they sign in with; null only for the seeded writer before anyone claims it. */
  email: string | null;
  /** The one who claimed the workshop, and invites the family. */
  isOwner: boolean;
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

/** Tells the server which zone the writer's days run in. */
export function updateTimeZone(timeZone: string): Promise<Account> {
  return api<{ account: Account }>('/api/account', { method: 'PATCH', body: { timeZone } }).then(
    (data) => data.account,
  );
}

/** The zone the browser runs in ('Europe/London'), or null when it will not say. */
export function browserTimeZone(): string | null {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof zone === 'string' && zone !== '' ? zone : null;
  } catch {
    return null;
  }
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
