import type { Account } from './account';
import { api, type ApiPath } from './api';
import { forgetAllDrafts } from './drafts';

/**
 * Signing in and the owner's Family page, as functions, and the pure helpers
 * their pages share. The session itself is a cookie the API sets and the
 * page never sees (HttpOnly); these calls only say who is signed in.
 * Types mirror the backend's `auth` and `family` features.
 */

export interface Session {
  /** Who is signed in; null for no one. */
  account: Account | null;
  /** Whether anyone has claimed the workshop yet; until then, the first registration does. */
  ownerExists: boolean;
}

export interface InviteInfo {
  purpose: 'join' | 'reset';
  /** The owner who sent it. */
  fromName: string;
  /** Whose password a reset link sets; null for a join link. */
  forName: string | null;
  expiresAt: string;
}

export interface Member {
  id: string;
  displayName: string;
  email: string;
  isOwner: boolean;
  joinedAt: string;
  lastSignedInAt: string | null;
}

export interface PendingInvite {
  id: string;
  purpose: 'join' | 'reset';
  note: string;
  forAccountId: string | null;
  forName: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface Family {
  members: Member[];
  invites: PendingInvite[];
  storage: { usedBytes: number; limitBytes: number };
}

export interface NewAccount {
  displayName: string;
  email: string;
  password: string;
  /** An invite's code; without one, only the first person can register (and claims the workshop). */
  code?: string;
}

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 200;
export const DISPLAY_NAME_MAX = 80;
export const EMAIL_MAX = 254;
export const NOTE_MAX = 80;

const accountOf = (data: { account: Account }) => data.account;

export function getSession(): Promise<Session> {
  return api<Session>('/api/auth/session');
}

export function register(input: NewAccount): Promise<Account> {
  return api<{ account: Account }>('/api/auth/register', { method: 'POST', body: input }).then(accountOf);
}

export function signIn(email: string, password: string): Promise<Account> {
  return api<{ account: Account }>('/api/auth/login', { method: 'POST', body: { email, password } }).then(
    accountOf,
  );
}

/** Ends the session. The drafts kept in this browser go too: they are the signed-in writer's. */
export function signOut(): Promise<void> {
  forgetAllDrafts();
  return api<void>('/api/auth/logout', { method: 'POST' });
}

export function lookupInvite(code: string): Promise<InviteInfo> {
  return api<{ invite: InviteInfo }>('/api/auth/invite', { method: 'POST', body: { code } }).then(
    (data) => data.invite,
  );
}

export function resetPassword(code: string, password: string): Promise<Account> {
  return api<{ account: Account }>('/api/auth/reset', { method: 'POST', body: { code, password } }).then(
    accountOf,
  );
}

export function getFamily(): Promise<Family> {
  return api<Family>('/api/family');
}

export function inviteToJoin(note: string): Promise<{ invite: PendingInvite; code: string }> {
  return api<{ invite: PendingInvite; code: string }>('/api/family/invites', {
    method: 'POST',
    body: { purpose: 'join', note },
  });
}

export function makeResetLink(accountId: string): Promise<{ invite: PendingInvite; code: string }> {
  return api<{ invite: PendingInvite; code: string }>('/api/family/invites', {
    method: 'POST',
    body: { purpose: 'reset', accountId },
  });
}

export function cancelInvite(id: string): Promise<void> {
  const path: ApiPath = `/api/family/invites/${encodeURIComponent(id)}`;
  return api<void>(path, { method: 'DELETE' });
}

/* ------------------------------------------------------------------ pure helpers */

const CODE = /^[A-Za-z0-9_-]{43}$/;

/**
 * The link the owner sends: the code after a '#', never in the address's
 * path or query, so it is not sent to any server or kept in its logs.
 */
export function inviteLink(origin: string, purpose: 'join' | 'reset', code: string): string {
  return `${origin}/${purpose === 'join' ? 'join' : 'reset'}#${code}`;
}

/** The code a link carries after its '#', or null when it carries none that could be one. */
export function codeFromHash(hash: string): string | null {
  const code = hash.replace(/^#/, '').trim();
  return CODE.test(code) ? code : null;
}

/** Why a new password will not do, or null when it will. */
export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `A password needs at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `A password is at most ${PASSWORD_MAX} characters.`;
  return null;
}

/**
 * Where to go after signing in: the page the writer was sent away from, if
 * it is one of this site's own, else their shelf. Anything else (another
 * site, a protocol, a path trick) is ignored.
 */
export function nextPath(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/stories';
  if (/^\/(sign-in|join|reset)(\/|\?|#|$)/.test(next)) return '/stories';
  return next;
}

/** 9 437 184 → "9.0 MB"; the database's size as the Family page says it. */
export function megabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
