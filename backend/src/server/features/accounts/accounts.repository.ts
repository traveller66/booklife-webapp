import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';

/**
 * The SQL for accounts, and nothing else: read the current account, change
 * its display name. Every query is static text with numbered parameters
 * and names the account, as every repository does.
 */

/** What the rest of the app sees: camelCase, dates as ISO strings. */
export interface Account {
  id: string;
  displayName: string;
  createdAt: string;
  updatedAt: string;
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

interface AccountRow {
  id: string;
  display_name: string;
  created_at: Date;
  updated_at: Date;
}

export interface AccountsRepository {
  get(accountId: string): Promise<Account | null>;
  /** Returns null when there is no such account. */
  update(accountId: string, displayName: string): Promise<Account | null>;
}

export function createAccountsRepository(given?: Queryable): AccountsRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;
  return {
    async get(accountId) {
      const { rows } = await db.query<AccountRow>(
        'SELECT id, display_name, created_at, updated_at FROM accounts WHERE id = $1',
        [accountId],
      );
      return rows[0] ? toAccount(rows[0]) : null;
    },

    async update(accountId, displayName) {
      const { rows } = await db.query<AccountRow>(
        `UPDATE accounts
            SET display_name = $2
          WHERE id = $1
          RETURNING id, display_name, created_at, updated_at`,
        [accountId, displayName],
      );
      return rows[0] ? toAccount(rows[0]) : null;
    },
  };
}

export function toAccount(row: AccountRow): Account {
  return {
    id: row.id,
    displayName: row.display_name,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
