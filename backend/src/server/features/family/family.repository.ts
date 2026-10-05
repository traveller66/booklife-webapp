import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import { INVITE_DAYS } from '@/server/auth/session-rules';

/**
 * The SQL for the owner's Family page, and nothing else: who can sign in,
 * the invites still waiting, making and cancelling one, and how much of the
 * database is used. Nothing here returns anyone's writing, or a code: an
 * invite's code is only ever stored as its hash.
 */

/** A person who can sign in, as the owner's list shows them. */
export interface Member {
  id: string;
  displayName: string;
  email: string;
  isOwner: boolean;
  joinedAt: string;
  lastSignedInAt: string | null;
}

/** An invite not used yet and not out of date. */
export interface PendingInvite {
  id: string;
  purpose: 'join' | 'reset';
  note: string;
  /** Whose password a reset link sets, and their name; null for a join link. */
  forAccountId: string | null;
  forName: string | null;
  expiresAt: string;
  createdAt: string;
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

export interface FamilyRepository {
  isOwner(accountId: string): Promise<boolean>;
  members(): Promise<Member[]>;
  pendingInvites(ownerId: string): Promise<PendingInvite[]>;
  /**
   * A join link, or a reset link for an account that can sign in; null when
   * the reset's account cannot (no such person, or the unclaimed seed).
   */
  createInvite(
    ownerId: string,
    invite: { purpose: 'join' | 'reset'; note: string; forAccountId: string | null },
    codeHash: string,
  ): Promise<PendingInvite | null>;
  /** True when a waiting invite of the owner's was cancelled. */
  cancelInvite(ownerId: string, inviteId: string): Promise<boolean>;
  /** The database's size on disk, in bytes. */
  storageBytes(): Promise<number>;
}

interface InviteRow {
  id: string;
  purpose: 'join' | 'reset';
  note: string;
  for_account_id: string | null;
  for_name: string | null;
  expires_at: Date;
  created_at: Date;
}

export function createFamilyRepository(given?: Queryable): FamilyRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;

  return {
    async isOwner(accountId) {
      const { rows } = await db.query<{ is_owner: boolean }>('SELECT is_owner FROM accounts WHERE id = $1', [
        accountId,
      ]);
      return rows[0]?.is_owner ?? false;
    },

    async members() {
      const { rows } = await db.query<{
        id: string;
        display_name: string;
        email: string;
        is_owner: boolean;
        created_at: Date;
        last_signed_in_at: Date | null;
      }>(
        `SELECT id, display_name, email, is_owner, created_at, last_signed_in_at
           FROM accounts
          WHERE email IS NOT NULL
          ORDER BY is_owner DESC, created_at, id`,
      );
      return rows.map((row) => ({
        id: row.id,
        displayName: row.display_name,
        email: row.email,
        isOwner: row.is_owner,
        joinedAt: row.created_at.toISOString(),
        lastSignedInAt: row.last_signed_in_at?.toISOString() ?? null,
      }));
    },

    async pendingInvites(ownerId) {
      const { rows } = await db.query<InviteRow>(
        `SELECT i.id, i.purpose, i.note, i.for_account_id, f.display_name AS for_name, i.expires_at, i.created_at
           FROM invites i
           LEFT JOIN accounts f ON f.id = i.for_account_id
          WHERE i.account_id = $1 AND i.used_at IS NULL AND i.expires_at > now()
          ORDER BY i.created_at DESC, i.id`,
        [ownerId],
      );
      return rows.map(toInvite);
    },

    async createInvite(ownerId, invite, codeHash) {
      const { rows } = await db.query<InviteRow>(
        `WITH made AS (
           INSERT INTO invites (account_id, purpose, for_account_id, note, code_hash, expires_at)
           SELECT $1, $2::text, $3::uuid, $4::text, $5::text, now() + make_interval(days => $6::integer)
            WHERE $3::uuid IS NULL OR EXISTS (SELECT 1 FROM accounts WHERE id = $3::uuid AND email IS NOT NULL)
           RETURNING id, purpose, note, for_account_id, expires_at, created_at
         )
         SELECT made.*, f.display_name AS for_name FROM made LEFT JOIN accounts f ON f.id = made.for_account_id`,
        [ownerId, invite.purpose, invite.forAccountId, invite.note, codeHash, INVITE_DAYS],
      );
      return rows[0] ? toInvite(rows[0]) : null;
    },

    async cancelInvite(ownerId, inviteId) {
      const result = await db.query(
        'DELETE FROM invites WHERE id = $1 AND account_id = $2 AND used_at IS NULL',
        [inviteId, ownerId],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async storageBytes() {
      const { rows } = await db.query<{ bytes: string }>(
        'SELECT pg_database_size(current_database())::text AS bytes',
      );
      return Number(rows[0]?.bytes ?? 0);
    },
  };
}

function toInvite(row: InviteRow): PendingInvite {
  return {
    id: row.id,
    purpose: row.purpose,
    note: row.note,
    forAccountId: row.for_account_id,
    forName: row.for_name,
    expiresAt: row.expires_at.toISOString(),
    createdAt: row.created_at.toISOString(),
  };
}
