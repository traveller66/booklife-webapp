import type { ZodType } from 'zod';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/local-account';
import {
  createAccountsRepository,
  type Account,
  type AccountsRepository,
} from '../accounts/accounts.repository';
import { AuthError, type Issue } from './auth.errors';
import { createAuthRepository, type AuthRepository, type InviteInfo } from './auth.repository';
import { InviteLookupSchema, LoginSchema, RegisterSchema, ResetSchema } from './auth.schemas';
import { digest, DUMMY_HASH, hashPassword, newToken, TOKEN_SHAPE, verifyPassword } from './auth.secrets';

/**
 * The work of signing in: check what came in, hash and compare passwords,
 * make and end sessions, spend invites. Knows nothing about HTTP or cookies;
 * the routes set the cookie from the token this hands back. A wrong email
 * and a wrong password get the same answer, in the same time.
 */

/** A session just made: the token for the cookie (never stored), and whose it is. */
export interface SignedIn {
  token: string;
  account: Account;
}

export interface AuthService {
  /** Joins with an invite's code, or, without one, claims a workshop that has no owner yet. */
  register(body: unknown): Promise<SignedIn>;
  signIn(body: unknown): Promise<SignedIn>;
  /** Ends the session the token names, if any. Never fails for a token that is not one. */
  signOut(token: string | undefined): Promise<void>;
  /** Sets a new password from a reset link's code, ends every old session, and signs in. */
  reset(body: unknown): Promise<SignedIn>;
  /** What an invite link is for, so its page can say so before asking anything. */
  invite(body: unknown): Promise<InviteInfo>;
  /** The account a session token belongs to; null when it belongs to none. */
  accountForSession(token: string | undefined): Promise<string | null>;
  /** Whether the workshop has been claimed, for the sign-in page. */
  ownerExists(): Promise<boolean>;
}

const WRONG_LOGIN = 'That email and password do not match.';

export function createAuthService(
  repository: AuthRepository = createAuthRepository(),
  accounts: AccountsRepository = createAccountsRepository(),
  seededId: string = LOCAL_ACCOUNT_ID,
): AuthService {
  async function sessionFor(accountId: string): Promise<SignedIn> {
    const token = newToken();
    await repository.createSession(accountId, digest(token));
    const account = await accounts.get(accountId);
    if (!account) throw new Error('The account vanished while signing in.');
    return { token, account };
  }

  return {
    async register(body) {
      const input = parse(RegisterSchema, body, 'That cannot be used to join as it is.');
      const passwordHash = await hashPassword(input.password);
      if (input.code) {
        const accountId = await repository.join(
          digest(input.code),
          input.displayName,
          input.email,
          passwordHash,
        );
        if (!accountId) throw expiredInvite();
        return sessionFor(accountId);
      }
      const accountId = await repository.claim(seededId, input.displayName, input.email, passwordHash);
      if (!accountId)
        throw new AuthError(
          'invite_needed',
          'This workshop already has an owner. Joining takes an invite from them.',
        );
      return sessionFor(accountId);
    },

    async signIn(body) {
      const input = parse(LoginSchema, body, WRONG_LOGIN);
      const found = await repository.findSignIn(input.email);
      // An unknown email is checked against a hash nobody matches, so it takes as long.
      const matches = await verifyPassword(input.password, found?.passwordHash ?? DUMMY_HASH);
      if (!found || !matches)
        throw new AuthError('invalid', WRONG_LOGIN, [{ path: 'password', message: WRONG_LOGIN }]);
      await repository.markSignedIn(found.id);
      // Housekeeping rides on a sign-in rather than on a clock, so nothing wakes the database by itself (step 33).
      await repository.deleteExpiredSessions();
      await repository.deleteSpentInvites();
      return sessionFor(found.id);
    },

    async signOut(token) {
      if (token && TOKEN_SHAPE.test(token)) await repository.deleteSession(digest(token));
    },

    async reset(body) {
      const input = parse(ResetSchema, body, 'That password cannot be set as it is.');
      const accountId = await repository.reset(digest(input.code), await hashPassword(input.password));
      if (!accountId) throw expiredInvite();
      return sessionFor(accountId);
    },

    async invite(body) {
      const { code } = parse(InviteLookupSchema, body, 'That link is not a BookLife invite.');
      const info = await repository.inviteInfo(digest(code));
      if (!info) throw expiredInvite();
      return info;
    },

    async accountForSession(token) {
      if (!token || !TOKEN_SHAPE.test(token)) return null;
      return repository.accountForSession(digest(token));
    },

    async ownerExists() {
      return repository.ownerExists();
    },
  };
}

function expiredInvite(): AuthError {
  return new AuthError(
    'not_found',
    'That link has been used, has run out, or was never sent. Ask for a new one.',
  );
}

function parse<T>(schema: ZodType<T>, input: unknown, message: string): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issues: Issue[] = parsed.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  throw new AuthError('invalid', message, issues);
}

let defaultService: AuthService | undefined;

/** The service the routes use, built once on first use so `next build` needs no database. */
export function authService(): AuthService {
  defaultService ??= createAuthService();
  return defaultService;
}
