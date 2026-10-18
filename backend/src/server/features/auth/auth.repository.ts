import type { Pool } from 'pg';
import { SESSION_DAYS } from '@/server/auth/session-rules';
import { getPool } from '@/server/db/pool';
import { AuthError } from './auth.errors';

/**
 * The SQL for signing in, and nothing else. Every query is static text with
 * numbered parameters. Tokens and codes arrive already hashed: nothing here
 * ever sees one in the clear. Each change that must happen together is one
 * statement (joining spends the invite and makes the account; a reset spends
 * the link, sets the password and ends that person's sessions), so a failure
 * part way leaves nothing half done. Postgres holds the rules (V10): one
 * email per account, one owner, a hash in the right shape.
 */

export { INVITE_DAYS, SESSION_DAYS } from '@/server/auth/session-rules';

/** What an invite link is for, as its page shows it before the form. */
export interface InviteInfo {
  purpose: 'join' | 'reset';
  /** The owner who sent it. */
  fromName: string;
  /** Whose password a reset link sets; null for a join link. */
  forName: string | null;
  expiresAt: string;
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

export interface AuthRepository {
  /** True once someone has claimed the workshop. */
  ownerExists(): Promise<boolean>;
  /**
   * The first registration: claims the seeded writer (and the work already
   * in it) as the owner's account, or makes the owner's account if that
   * writer is gone. Returns null when the workshop already has an owner.
   */
  claim(seededId: string, name: string, email: string, passwordHash: string): Promise<string | null>;
  /** Spends a join invite and makes the account in one statement; null when the code is not a usable join invite. */
  join(codeHash: string, name: string, email: string, passwordHash: string): Promise<string | null>;
  /** The account an email signs in to, and its hash; null when none. */
  findSignIn(email: string): Promise<{ id: string; passwordHash: string } | null>;
  markSignedIn(accountId: string): Promise<void>;
  createSession(accountId: string, tokenHash: string): Promise<void>;
  /** The account a live session belongs to; null for none, an expired one, or one whose account cannot sign in. */
  accountForSession(tokenHash: string): Promise<string | null>;
  deleteSession(tokenHash: string): Promise<void>;
  /** Forgets sessions that have ended. Returns how many. */
  deleteExpiredSessions(): Promise<number>;
  /** Forgets invites spent or run out more than a week ago (step 33). Returns how many. */
  deleteSpentInvites(): Promise<number>;
  inviteInfo(codeHash: string): Promise<InviteInfo | null>;
  /** Spends a reset link: sets the password and ends every session of that account. Returns the account, or null. */
  reset(codeHash: string, passwordHash: string): Promise<string | null>;
}

const UNIQUE_VIOLATION = '23505';

export function createAuthRepository(given?: Queryable): AuthRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;

  return {
    async ownerExists() {
      const { rows } = await db.query<{ exists: boolean }>(
        'SELECT EXISTS (SELECT 1 FROM accounts WHERE is_owner) AS exists',
      );
      return rows[0]?.exists ?? false;
    },

    async claim(seededId, name, email, passwordHash) {
      const { rows } = await translated(() =>
        db.query<{ id: string }>(
          `WITH claimed AS (
             UPDATE accounts
                SET display_name = $2, email = $3, password_hash = $4, is_owner = true, last_signed_in_at = now()
              WHERE id = $1 AND email IS NULL AND NOT EXISTS (SELECT 1 FROM accounts WHERE is_owner)
              RETURNING id
           ), created AS (
             INSERT INTO accounts (display_name, email, password_hash, is_owner, last_signed_in_at)
             SELECT $2, $3, $4, true, now()
              WHERE NOT EXISTS (SELECT 1 FROM claimed)
                AND NOT EXISTS (SELECT 1 FROM accounts WHERE id = $1 AND email IS NULL)
                AND NOT EXISTS (SELECT 1 FROM accounts WHERE is_owner)
             RETURNING id
           )
           SELECT id FROM claimed UNION ALL SELECT id FROM created`,
          [seededId, name, email, passwordHash],
        ),
      );
      return rows[0]?.id ?? null;
    },

    async join(codeHash, name, email, passwordHash) {
      const { rows } = await translated(() =>
        db.query<{ id: string }>(
          `WITH spent AS (
             UPDATE invites SET used_at = now()
              WHERE code_hash = $1 AND purpose = 'join' AND used_at IS NULL AND expires_at > now()
              RETURNING id
           )
           INSERT INTO accounts (display_name, email, password_hash, last_signed_in_at)
           SELECT $2, $3, $4, now() FROM spent
           RETURNING id`,
          [codeHash, name, email, passwordHash],
        ),
      );
      return rows[0]?.id ?? null;
    },

    async findSignIn(email) {
      const { rows } = await db.query<{ id: string; password_hash: string }>(
        'SELECT id, password_hash FROM accounts WHERE email = $1 AND password_hash IS NOT NULL',
        [email],
      );
      return rows[0] ? { id: rows[0].id, passwordHash: rows[0].password_hash } : null;
    },

    async markSignedIn(accountId) {
      await db.query('UPDATE accounts SET last_signed_in_at = now() WHERE id = $1', [accountId]);
    },

    async createSession(accountId, tokenHash) {
      await db.query(
        `INSERT INTO sessions (account_id, token_hash, expires_at)
         VALUES ($1, $2, now() + make_interval(days => $3::integer))`,
        [accountId, tokenHash, SESSION_DAYS],
      );
    },

    async accountForSession(tokenHash) {
      const { rows } = await db.query<{ account_id: string }>(
        `SELECT s.account_id
           FROM sessions s
           JOIN accounts a ON a.id = s.account_id
          WHERE s.token_hash = $1 AND s.expires_at > now() AND a.email IS NOT NULL`,
        [tokenHash],
      );
      return rows[0]?.account_id ?? null;
    },

    async deleteSession(tokenHash) {
      await db.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
    },

    async deleteExpiredSessions() {
      const result = await db.query('DELETE FROM sessions WHERE expires_at <= now()');
      return result.rowCount ?? 0;
    },

    async deleteSpentInvites() {
      // A week's grace, so a link that has just been used or just run out can still be seen to have been.
      const result = await db.query(
        `DELETE FROM invites
          WHERE (used_at IS NOT NULL AND used_at <= now() - interval '7 days')
             OR expires_at <= now() - interval '7 days'`,
      );
      return result.rowCount ?? 0;
    },

    async inviteInfo(codeHash) {
      const { rows } = await db.query<{
        purpose: 'join' | 'reset';
        from_name: string;
        for_name: string | null;
        expires_at: Date;
      }>(
        `SELECT i.purpose, o.display_name AS from_name, f.display_name AS for_name, i.expires_at
           FROM invites i
           JOIN accounts o ON o.id = i.account_id
           LEFT JOIN accounts f ON f.id = i.for_account_id
          WHERE i.code_hash = $1 AND i.used_at IS NULL AND i.expires_at > now()`,
        [codeHash],
      );
      const row = rows[0];
      return row
        ? {
            purpose: row.purpose,
            fromName: row.from_name,
            forName: row.for_name,
            expiresAt: row.expires_at.toISOString(),
          }
        : null;
    },

    async reset(codeHash, passwordHash) {
      const { rows } = await db.query<{ id: string }>(
        `WITH spent AS (
           UPDATE invites SET used_at = now()
            WHERE code_hash = $1 AND purpose = 'reset' AND used_at IS NULL AND expires_at > now()
            RETURNING for_account_id
         ), changed AS (
           UPDATE accounts a SET password_hash = $2
             FROM spent
            WHERE a.id = spent.for_account_id AND a.email IS NOT NULL
            RETURNING a.id
         ), ended AS (
           DELETE FROM sessions s USING changed WHERE s.account_id = changed.id
         )
         SELECT id FROM changed`,
        [codeHash, passwordHash],
      );
      return rows[0]?.id ?? null;
    },
  };
}

/** Turns Postgres refusing a second account for an email, or a second owner, into the feature's own errors. */
async function translated<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isPgError(error) && error.code === UNIQUE_VIOLATION) {
      if (error.constraint === 'accounts_email_key') {
        throw new AuthError('email_taken', 'That email already has an account. Sign in instead.', [
          { path: 'email', message: 'That email already has an account.' },
        ]);
      }
      if (error.constraint === 'accounts_one_owner_idx') {
        throw new AuthError(
          'invite_needed',
          'This workshop already has an owner. Joining takes an invite from them.',
        );
      }
    }
    throw error;
  }
}

function isPgError(error: unknown): error is Error & { code?: string; constraint?: string } {
  return error instanceof Error && 'code' in error;
}
