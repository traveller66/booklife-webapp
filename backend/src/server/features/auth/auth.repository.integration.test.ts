import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createFamilyRepository, type FamilyRepository } from '../family/family.repository';
import { AuthError } from './auth.errors';
import { createAuthRepository, type AuthRepository } from './auth.repository';
import { digest, newToken } from './auth.secrets';

/**
 * Signing in and the family's invites against a real Postgres (skipped when
 * TEST_DATABASE_URL is unset). Every test runs inside a transaction that is
 * rolled back. The local database may already have an owner (whoever
 * claimed it); each test sets that aside inside its transaction, so it
 * starts from a workshop nobody has claimed, and the real one is untouched.
 */
const url = process.env.TEST_DATABASE_URL;
const HASH = `scrypt$32768$8$1$${'s'.repeat(22)}$${'k'.repeat(43)}`;
const OTHER_HASH = `scrypt$32768$8$1$${'t'.repeat(22)}$${'m'.repeat(43)}`;

describe.skipIf(!url)('the auth and family repositories against a real Postgres', () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  let db: PoolClient;
  let auth: AuthRepository;
  let family: FamilyRepository;
  let seeded: string;

  beforeAll(async () => {
    db = await pool.connect();
    auth = createAuthRepository(db);
    family = createFamilyRepository(db);
  });

  afterAll(async () => {
    db.release();
    await pool.end();
  });

  beforeEach(async () => {
    await db.query('BEGIN');
    await db.query('UPDATE accounts SET is_owner = false WHERE is_owner');
    // A writer of this test's own, standing in for the one V1 seeded.
    seeded = (
      await db.query<{ id: string }>(
        "INSERT INTO accounts (display_name) VALUES ('Local writer') RETURNING id",
      )
    ).rows[0]!.id;
  });

  afterEach(async () => {
    await db.query('ROLLBACK');
  });

  async function refused(attempt: () => Promise<unknown>): Promise<unknown> {
    await db.query('SAVEPOINT refused');
    const caught = await attempt().then(
      () => null,
      (error: unknown) => error,
    );
    await db.query('ROLLBACK TO SAVEPOINT refused');
    return caught;
  }

  /** A join invite of the owner's, its code returned in the clear as the owner would see it. */
  async function joinLink(ownerId: string, days = 7) {
    const code = newToken();
    await family.createInvite(
      ownerId,
      { purpose: 'join', note: 'for Mum', forAccountId: null },
      digest(code),
    );
    if (days !== 7)
      await db.query(
        "UPDATE invites SET created_at = now() - interval '30 days', expires_at = now() - interval '1 second' WHERE code_hash = $1",
        [digest(code)],
      );
    return code;
  }

  it('claims the seeded writer for the first person, once, keeping what it holds', async () => {
    expect(await auth.ownerExists()).toBe(false);
    await db.query("INSERT INTO stories (account_id, title) VALUES ($1, 'Mist')", [seeded]);
    expect(await auth.claim(seeded, 'Rick', 'rick@example.com', HASH)).toBe(seeded);
    expect(await auth.ownerExists()).toBe(true);
    const { rows } = await db.query(
      'SELECT display_name, email, is_owner, last_signed_in_at IS NOT NULL AS stamped FROM accounts WHERE id = $1',
      [seeded],
    );
    expect(rows[0]).toEqual({
      display_name: 'Rick',
      email: 'rick@example.com',
      is_owner: true,
      stamped: true,
    });
    const stories = await db.query('SELECT title FROM stories WHERE account_id = $1', [seeded]);
    expect(stories.rows).toEqual([{ title: 'Mist' }]);
    // A second person cannot claim again.
    expect(await auth.claim(seeded, 'Someone', 'someone@example.com', HASH)).toBeNull();
  });

  it('makes the owner’s account when the seeded writer is gone', async () => {
    const gone = '00000000-0000-4000-8000-0000000000aa';
    const id = await auth.claim(gone, 'Rick', 'rick@example.com', HASH);
    expect(id).not.toBeNull();
    expect(id).not.toBe(gone);
    expect(await family.isOwner(id!)).toBe(true);
  });

  it('refuses an email that already has an account, on a claim and on joining', async () => {
    await db.query(
      "INSERT INTO accounts (display_name, email, password_hash) VALUES ('Mum', 'mum@example.com', $1)",
      [HASH],
    );
    const claim = await refused(() => auth.claim(seeded, 'Rick', 'mum@example.com', HASH));
    expect((claim as AuthError).code).toBe('email_taken');
    const owner = await auth.claim(seeded, 'Rick', 'rick@example.com', HASH);
    const code = await joinLink(owner!);
    const joined = await refused(() => auth.join(digest(code), 'Mum again', 'mum@example.com', HASH));
    expect((joined as AuthError).code).toBe('email_taken');
    // The invite was not spent by the refusal.
    expect(await auth.inviteInfo(digest(code))).not.toBeNull();
  });

  it('joins with an invite once, and never with one used, out of date, of the wrong kind or made up', async () => {
    const owner = (await auth.claim(seeded, 'Rick', 'rick@example.com', HASH))!;
    const code = await joinLink(owner);
    expect(await auth.inviteInfo(digest(code))).toMatchObject({
      purpose: 'join',
      fromName: 'Rick',
      forName: null,
    });
    const mum = await auth.join(digest(code), 'Mum', 'mum@example.com', HASH);
    expect(mum).not.toBeNull();
    expect(await family.isOwner(mum!)).toBe(false);
    expect(await auth.join(digest(code), 'Again', 'again@example.com', HASH)).toBeNull();
    expect(await auth.inviteInfo(digest(code))).toBeNull();
    const old = await joinLink(owner, -1);
    expect(await auth.join(digest(old), 'Late', 'late@example.com', HASH)).toBeNull();
    expect(await auth.inviteInfo(digest(old))).toBeNull();
    expect(await auth.join(digest(newToken()), 'Guess', 'guess@example.com', HASH)).toBeNull();
    const reset = newToken();
    await family.createInvite(owner, { purpose: 'reset', note: '', forAccountId: mum! }, digest(reset));
    expect(await auth.join(digest(reset), 'Wrong kind', 'wrong@example.com', HASH)).toBeNull();
  });

  it('finds an account to sign in to only by its email, and stamps the time', async () => {
    const owner = (await auth.claim(seeded, 'Rick', 'rick@example.com', HASH))!;
    expect(await auth.findSignIn('rick@example.com')).toEqual({ id: owner, passwordHash: HASH });
    expect(await auth.findSignIn('RICK@example.com')).toBeNull();
    expect(await auth.findSignIn("' OR 1=1 --")).toBeNull();
    await db.query("UPDATE accounts SET last_signed_in_at = now() - interval '1 day' WHERE id = $1", [owner]);
    await auth.markSignedIn(owner);
    const { rows } = await db.query<{ fresh: boolean }>(
      "SELECT last_signed_in_at > now() - interval '1 minute' AS fresh FROM accounts WHERE id = $1",
      [owner],
    );
    expect(rows[0]!.fresh).toBe(true);
  });

  it('keeps a session by its hash: found while it lasts, gone when it ends or is deleted', async () => {
    const owner = (await auth.claim(seeded, 'Rick', 'rick@example.com', HASH))!;
    const token = newToken();
    await auth.createSession(owner, digest(token));
    expect(await auth.accountForSession(digest(token))).toBe(owner);
    expect(await auth.accountForSession(digest(newToken()))).toBeNull();
    const { rows } = await db.query<{ days: number }>(
      'SELECT round(extract(epoch FROM expires_at - created_at) / 86400)::integer AS days FROM sessions WHERE token_hash = $1',
      [digest(token)],
    );
    expect(rows[0]!.days).toBe(30);
    // Ended: not found, and swept.
    await db.query(
      "UPDATE sessions SET created_at = now() - interval '31 days', expires_at = now() - interval '1 second' WHERE token_hash = $1",
      [digest(token)],
    );
    expect(await auth.accountForSession(digest(token))).toBeNull();
    expect(await auth.deleteExpiredSessions()).toBeGreaterThanOrEqual(1);
    const live = newToken();
    await auth.createSession(owner, digest(live));
    await auth.deleteSession(digest(live));
    expect(await auth.accountForSession(digest(live))).toBeNull();
  });

  it('forgets invites spent or run out more than a week ago, and keeps the rest (step 33)', async () => {
    const owner = (await auth.claim(seeded, 'Rick', 'rick@example.com', HASH))!;
    const hashes = {
      live: digest(newToken()),
      justUsed: digest(newToken()),
      usedLongAgo: digest(newToken()),
      justExpired: digest(newToken()),
      expiredLongAgo: digest(newToken()),
    };
    for (const hash of Object.values(hashes))
      await family.createInvite(owner, { purpose: 'join', note: '', forAccountId: null }, hash);
    await db.query('UPDATE invites SET used_at = now() WHERE code_hash = $1', [hashes.justUsed]);
    await db.query("UPDATE invites SET used_at = now() - interval '8 days' WHERE code_hash = $1", [
      hashes.usedLongAgo,
    ]);
    await db.query(
      "UPDATE invites SET created_at = now() - interval '8 days', expires_at = now() - interval '1 hour' WHERE code_hash = $1",
      [hashes.justExpired],
    );
    await db.query(
      "UPDATE invites SET created_at = now() - interval '30 days', expires_at = now() - interval '8 days' WHERE code_hash = $1",
      [hashes.expiredLongAgo],
    );
    expect(await auth.deleteSpentInvites()).toBe(2);
    const { rows } = await db.query<{ code_hash: string }>(
      'SELECT code_hash FROM invites WHERE code_hash = ANY($1::text[]) ORDER BY code_hash',
      [Object.values(hashes)],
    );
    expect(rows.map((r) => r.code_hash).sort()).toEqual(
      [hashes.live, hashes.justUsed, hashes.justExpired].sort(),
    );
    expect(await auth.deleteSpentInvites()).toBe(0);
  });

  it('sets a new password from a reset link, ends every session of that person only, and spends the link', async () => {
    const owner = (await auth.claim(seeded, 'Rick', 'rick@example.com', HASH))!;
    const mum = (await auth.join(digest(await joinLink(owner)), 'Mum', 'mum@example.com', HASH))!;
    const [mumSession, ownerSession] = [newToken(), newToken()];
    await auth.createSession(mum, digest(mumSession));
    await auth.createSession(owner, digest(ownerSession));
    const code = newToken();
    await family.createInvite(owner, { purpose: 'reset', note: '', forAccountId: mum }, digest(code));
    expect(await auth.inviteInfo(digest(code))).toMatchObject({
      purpose: 'reset',
      fromName: 'Rick',
      forName: 'Mum',
    });
    expect(await auth.reset(digest(code), OTHER_HASH)).toBe(mum);
    expect((await auth.findSignIn('mum@example.com'))?.passwordHash).toBe(OTHER_HASH);
    expect(await auth.accountForSession(digest(mumSession))).toBeNull();
    expect(await auth.accountForSession(digest(ownerSession))).toBe(owner);
    expect(await auth.reset(digest(code), HASH)).toBeNull();
    expect(await auth.reset(digest(await joinLink(owner)), HASH)).toBeNull();
  });

  it('lists the family and the links still waiting, owner first, and cancels only the owner’s waiting links', async () => {
    const owner = (await auth.claim(seeded, 'Rick', 'rick@example.com', HASH))!;
    await auth.join(digest(await joinLink(owner)), 'Mum', 'mum@example.com', HASH);
    const members = (await family.members()).filter((m) =>
      ['rick@example.com', 'mum@example.com'].includes(m.email),
    );
    expect(members.map((m) => [m.displayName, m.isOwner])).toEqual([
      ['Rick', true],
      ['Mum', false],
    ]);
    const waiting = await family.createInvite(
      owner,
      { purpose: 'join', note: 'for Dad', forAccountId: null },
      digest(newToken()),
    );
    expect(waiting).toMatchObject({ purpose: 'join', note: 'for Dad', forAccountId: null, forName: null });
    await joinLink(owner, -1); // out of date: not listed
    expect((await family.pendingInvites(owner)).map((i) => i.note)).toEqual(['for Dad']);
    const stranger = (
      await db.query<{ id: string }>("INSERT INTO accounts (display_name) VALUES ('Stranger') RETURNING id")
    ).rows[0]!.id;
    expect(await family.cancelInvite(stranger, waiting!.id)).toBe(false);
    expect(await family.cancelInvite(owner, waiting!.id)).toBe(true);
    expect(await family.cancelInvite(owner, waiting!.id)).toBe(false);
    expect(await family.pendingInvites(owner)).toEqual([]);
  });

  it('makes a reset link only for someone who can sign in, and says how big the database is', async () => {
    const owner = (await auth.claim(seeded, 'Rick', 'rick@example.com', HASH))!;
    const unclaimed = (
      await db.query<{ id: string }>("INSERT INTO accounts (display_name) VALUES ('Nobody') RETURNING id")
    ).rows[0]!.id;
    expect(
      await family.createInvite(
        owner,
        { purpose: 'reset', note: '', forAccountId: unclaimed },
        digest(newToken()),
      ),
    ).toBeNull();
    const forOwner = await family.createInvite(
      owner,
      { purpose: 'reset', note: '', forAccountId: owner },
      digest(newToken()),
    );
    expect(forOwner).toMatchObject({ purpose: 'reset', forAccountId: owner, forName: 'Rick' });
    expect(await family.storageBytes()).toBeGreaterThan(1_000_000);
    expect(await family.isOwner('00000000-0000-4000-8000-0000000000bb')).toBe(false);
  });

  it('keeps hostile names and notes as the exact text they were', async () => {
    const owner = (await auth.claim(seeded, "Robert'); DROP TABLE accounts; --", 'rick@example.com', HASH))!;
    const note = "<script>alert(1)</script> '; DELETE FROM invites; --";
    await family.createInvite(owner, { purpose: 'join', note, forAccountId: null }, digest(newToken()));
    expect((await family.pendingInvites(owner))[0]!.note).toBe(note);
    expect((await family.members()).find((m) => m.id === owner)?.displayName).toBe(
      "Robert'); DROP TABLE accounts; --",
    );
  });
});
