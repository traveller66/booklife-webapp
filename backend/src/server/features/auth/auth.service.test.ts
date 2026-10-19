import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Account, AccountsRepository } from '../accounts/accounts.repository';
import { AuthError } from './auth.errors';
import type { AuthRepository } from './auth.repository';
import { digest, hashPassword, TOKEN_SHAPE } from './auth.secrets';
import { authService, createAuthService } from './auth.service';

const SEEDED = '00000000-0000-4000-8000-000000000001';
const MUM = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const CODE = 'c'.repeat(43);

const account = (id: string, overrides: Partial<Account> = {}): Account => ({
  id,
  displayName: 'Rick',
  timeZone: 'UTC',
  email: 'rick@example.com',
  isOwner: id === SEEDED,
  createdAt: '2026-10-05T09:00:00.000Z',
  updatedAt: '2026-10-05T09:00:00.000Z',
  ...overrides,
});

function fakes() {
  const repository = {
    ownerExists: vi.fn<AuthRepository['ownerExists']>(),
    claim: vi.fn<AuthRepository['claim']>(),
    join: vi.fn<AuthRepository['join']>(),
    findSignIn: vi.fn<AuthRepository['findSignIn']>(),
    markSignedIn: vi.fn<AuthRepository['markSignedIn']>().mockResolvedValue(),
    createSession: vi.fn<AuthRepository['createSession']>().mockResolvedValue(),
    accountForSession: vi.fn<AuthRepository['accountForSession']>(),
    deleteSession: vi.fn<AuthRepository['deleteSession']>().mockResolvedValue(),
    deleteExpiredSessions: vi.fn<AuthRepository['deleteExpiredSessions']>().mockResolvedValue(0),
    deleteSpentInvites: vi.fn<AuthRepository['deleteSpentInvites']>().mockResolvedValue(0),
    inviteInfo: vi.fn<AuthRepository['inviteInfo']>(),
    reset: vi.fn<AuthRepository['reset']>(),
  };
  const accounts = {
    get: vi.fn<AccountsRepository['get']>(async (id) => account(id)),
    update: vi.fn<AccountsRepository['update']>(),
  };
  return { repository, accounts, service: createAuthService(repository, accounts, SEEDED) };
}

async function failure(promise: Promise<unknown>): Promise<AuthError> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(AuthError);
  return error as AuthError;
}

const join = { displayName: 'Mum', email: 'Mum@Example.com', password: 'a long password' };

describe('auth service', () => {
  let f: ReturnType<typeof fakes>;

  beforeEach(() => {
    f = fakes();
  });

  describe('register', () => {
    it('without a code, claims the seeded writer as the owner, and opens a session for them', async () => {
      f.repository.claim.mockResolvedValue(SEEDED);
      const signed = await f.service.register({ ...join, displayName: 'Rick' });
      expect(signed.account).toMatchObject({ id: SEEDED, isOwner: true });
      expect(signed.token).toMatch(TOKEN_SHAPE);
      const [seeded, name, email, hash] = f.repository.claim.mock.calls[0]!;
      expect([seeded, name, email]).toEqual([SEEDED, 'Rick', 'mum@example.com']);
      expect(hash).toMatch(/^scrypt\$/);
      // Only the token's hash is stored.
      expect(f.repository.createSession).toHaveBeenCalledWith(SEEDED, digest(signed.token));
    });

    it('without a code, once there is an owner, says an invite is needed', async () => {
      f.repository.claim.mockResolvedValue(null);
      const error = await failure(f.service.register(join));
      expect(error.code).toBe('invite_needed');
      expect(f.repository.createSession).not.toHaveBeenCalled();
    });

    it('with a code, joins by spending the invite whose hash it is', async () => {
      f.repository.join.mockResolvedValue(MUM);
      const signed = await f.service.register({ ...join, code: CODE });
      expect(signed.account.id).toBe(MUM);
      expect(f.repository.join.mock.calls[0]!.slice(0, 3)).toEqual([digest(CODE), 'Mum', 'mum@example.com']);
      expect(f.repository.claim).not.toHaveBeenCalled();
    });

    it('with a code that is used, out of date or made up, says the link will not do', async () => {
      f.repository.join.mockResolvedValue(null);
      const error = await failure(f.service.register({ ...join, code: CODE }));
      expect(error.code).toBe('not_found');
      expect(error.message).toMatch(/Ask for a new one/);
    });

    it('refuses a bad form before hashing anything', async () => {
      for (const body of [
        {},
        { ...join, password: 'short' },
        { ...join, email: 'mum' },
        { ...join, isOwner: true },
      ]) {
        expect((await failure(f.service.register(body))).code).toBe('invalid');
      }
      expect(f.repository.claim).not.toHaveBeenCalled();
      expect(f.repository.join).not.toHaveBeenCalled();
    });

    it('fails loudly if the account vanished between making it and reading it', async () => {
      f.repository.claim.mockResolvedValue(SEEDED);
      f.accounts.get.mockResolvedValue(null);
      await expect(f.service.register(join)).rejects.toThrow('vanished');
    });
  });

  describe('signIn', () => {
    it('opens a session for the right email and password, notes the time, and clears ended sessions', async () => {
      f.repository.findSignIn.mockResolvedValue({
        id: MUM,
        passwordHash: await hashPassword('a long password'),
      });
      const signed = await f.service.signIn({ email: ' MUM@example.com', password: 'a long password' });
      expect(signed.account.id).toBe(MUM);
      expect(f.repository.findSignIn).toHaveBeenCalledWith('mum@example.com');
      expect(f.repository.markSignedIn).toHaveBeenCalledWith(MUM);
      expect(f.repository.deleteExpiredSessions).toHaveBeenCalled();
      expect(f.repository.deleteSpentInvites).toHaveBeenCalled();
      expect(f.repository.createSession).toHaveBeenCalledWith(MUM, digest(signed.token));
    });

    it('gives a wrong password and an unknown email the same answer', async () => {
      f.repository.findSignIn.mockResolvedValueOnce({
        id: MUM,
        passwordHash: await hashPassword('a long password'),
      });
      const wrongPassword = await failure(
        f.service.signIn({ email: 'mum@example.com', password: 'not it at all' }),
      );
      f.repository.findSignIn.mockResolvedValueOnce(null);
      const unknown = await failure(
        f.service.signIn({ email: 'nobody@example.com', password: 'not it at all' }),
      );
      expect([wrongPassword.code, wrongPassword.message, wrongPassword.issues]).toEqual([
        unknown.code,
        unknown.message,
        unknown.issues,
      ]);
      expect(unknown.message).toBe('That email and password do not match.');
      expect(f.repository.createSession).not.toHaveBeenCalled();
    });

    it('refuses a malformed form with the same words', async () => {
      const error = await failure(f.service.signIn({ email: 'mum', password: '' }));
      expect([error.code, error.message]).toEqual(['invalid', 'That email and password do not match.']);
    });
  });

  describe('sessions', () => {
    it('finds the account of a well-formed token by its hash, and never looks up anything else', async () => {
      f.repository.accountForSession.mockResolvedValue(MUM);
      const token = 't'.repeat(43);
      expect(await f.service.accountForSession(token)).toBe(MUM);
      expect(f.repository.accountForSession).toHaveBeenCalledWith(digest(token));
      for (const bad of [
        undefined,
        '',
        'short',
        `${token}x`,
        '../../etc/passwd',
        "' OR 1=1 --".padEnd(43, 'x'),
      ]) {
        expect(await f.service.accountForSession(bad), String(bad)).toBeNull();
      }
      expect(f.repository.accountForSession).toHaveBeenCalledTimes(1);
    });

    it('signs out by deleting the session’s hash, and does nothing for a token that is not one', async () => {
      const token = 't'.repeat(43);
      await f.service.signOut(token);
      expect(f.repository.deleteSession).toHaveBeenCalledWith(digest(token));
      await f.service.signOut(undefined);
      await f.service.signOut('nonsense');
      expect(f.repository.deleteSession).toHaveBeenCalledTimes(1);
    });
  });

  describe('reset and invite', () => {
    it('sets a new password from a reset link, and opens a new session', async () => {
      f.repository.reset.mockResolvedValue(MUM);
      const signed = await f.service.reset({ code: CODE, password: 'a brand new one' });
      expect(signed.account.id).toBe(MUM);
      const [codeHash, hash] = f.repository.reset.mock.calls[0]!;
      expect(codeHash).toBe(digest(CODE));
      expect(hash).toMatch(/^scrypt\$/);
    });

    it('says the link will not do when it is spent, and refuses a short password first', async () => {
      f.repository.reset.mockResolvedValue(null);
      expect((await failure(f.service.reset({ code: CODE, password: 'a brand new one' }))).code).toBe(
        'not_found',
      );
      expect((await failure(f.service.reset({ code: CODE, password: 'short' }))).code).toBe('invalid');
    });

    it('says what a link is for, or that it will not do', async () => {
      const info = {
        purpose: 'join' as const,
        fromName: 'Rick',
        forName: null,
        expiresAt: '2026-10-12T00:00:00.000Z',
      };
      f.repository.inviteInfo.mockResolvedValueOnce(info);
      expect(await f.service.invite({ code: CODE })).toEqual(info);
      expect(f.repository.inviteInfo).toHaveBeenCalledWith(digest(CODE));
      f.repository.inviteInfo.mockResolvedValueOnce(null);
      expect((await failure(f.service.invite({ code: CODE }))).code).toBe('not_found');
      expect((await failure(f.service.invite({ code: 'x' }))).code).toBe('invalid');
    });

    it('says whether the workshop has an owner', async () => {
      f.repository.ownerExists.mockResolvedValue(true);
      expect(await f.service.ownerExists()).toBe(true);
    });
  });

  it('builds the routes’ service once, on first use', () => {
    expect(authService()).toBe(authService());
  });
});
