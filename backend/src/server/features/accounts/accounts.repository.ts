import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import { AccountError } from './accounts.errors';
import type { UpdateAccountInput } from './accounts.schemas';

/**
 * The SQL for accounts, and nothing else: read the current account (with
 * the email it signs in with and whether it is the owner), change its
 * display name or its time zone. Every query is static text with
 * numbered parameters and names the account, as every repository does; a
 * partial update uses COALESCE so the statement never changes shape.
 */

/** What the rest of the app sees: camelCase, dates as ISO strings. */
export interface Account {
  id: string;
  displayName: string;
  /** Where the writer's days begin and end ('Europe/London'); 'UTC' until the website says. */
  timeZone: string;
  /** What the person signs in with; null for the seeded writer until someone claims it. */
  email: string | null;
  /** The one who claimed the workshop, and invites the family. */
  isOwner: boolean;
  createdAt: string;
  updatedAt: string;
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

interface AccountRow {
  id: string;
  display_name: string;
  time_zone: string;
  email: string | null;
  is_owner: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface AccountsRepository {
  get(accountId: string): Promise<Account | null>;
  /** Returns null when there is no such account; throws `invalid` for a zone Postgres does not know. */
  update(accountId: string, patch: UpdateAccountInput): Promise<Account | null>;
}

const CHECK_VIOLATION = '23514';

export function createAccountsRepository(given?: Queryable): AccountsRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;
  return {
    async get(accountId) {
      const { rows } = await db.query<AccountRow>(
        'SELECT id, display_name, time_zone, email, is_owner, created_at, updated_at FROM accounts WHERE id = $1',
        [accountId],
      );
      return rows[0] ? toAccount(rows[0]) : null;
    },

    async update(accountId, patch) {
      try {
        const { rows } = await db.query<AccountRow>(
          `UPDATE accounts
              SET display_name = COALESCE($2, display_name),
                  time_zone    = COALESCE($3, time_zone)
            WHERE id = $1
            RETURNING id, display_name, time_zone, email, is_owner, created_at, updated_at`,
          [accountId, patch.displayName ?? null, patch.timeZone ?? null],
        );
        return rows[0] ? toAccount(rows[0]) : null;
      } catch (error) {
        if (
          isPgError(error) &&
          error.code === CHECK_VIOLATION &&
          error.constraint === 'accounts_time_zone_known'
        ) {
          throw new AccountError('invalid', 'That time zone cannot be saved as it is.', [
            { path: 'timeZone', message: 'That is not a time zone this workshop knows.' },
          ]);
        }
        throw error;
      }
    },
  };
}

function isPgError(error: unknown): error is Error & { code?: string; constraint?: string } {
  return error instanceof Error && 'code' in error;
}

export function toAccount(row: AccountRow): Account {
  return {
    id: row.id,
    displayName: row.display_name,
    timeZone: row.time_zone,
    email: row.email,
    isOwner: row.is_owner,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
