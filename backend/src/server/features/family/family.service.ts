import type { ZodType } from 'zod';
import { AuthError, type Issue } from '../auth/auth.errors';
import { CreateInviteSchema, InviteIdSchema } from '../auth/auth.schemas';
import { digest, newToken } from '../auth/auth.secrets';
import {
  createFamilyRepository,
  type FamilyRepository,
  type Member,
  type PendingInvite,
} from './family.repository';

/**
 * The owner's Family page: who can sign in, the links still waiting, a new
 * join or reset link, and how much of the free database is used. Only the
 * owner gets past the first line of any method; everyone else is told it is
 * not theirs to see.
 */

/** Neon's free plan: 0.5 GB per project (references/free-tier-limits.md). */
export const STORAGE_LIMIT_BYTES = 512 * 1024 * 1024;

export interface Family {
  members: Member[];
  invites: PendingInvite[];
  storage: { usedBytes: number; limitBytes: number };
}

export interface FamilyService {
  get(accountId: string): Promise<Family>;
  /** A new link. The code is in the answer once, here, and stored only as its hash. */
  invite(accountId: string, body: unknown): Promise<{ invite: PendingInvite; code: string }>;
  cancel(accountId: string, inviteId: unknown): Promise<void>;
}

export function createFamilyService(repository: FamilyRepository = createFamilyRepository()): FamilyService {
  async function owner(accountId: string): Promise<void> {
    if (!(await repository.isOwner(accountId)))
      throw new AuthError('forbidden', 'Only the workshop’s owner looks after the family.');
  }

  return {
    async get(accountId) {
      await owner(accountId);
      const [members, invites, usedBytes] = await Promise.all([
        repository.members(),
        repository.pendingInvites(accountId),
        repository.storageBytes(),
      ]);
      return { members, invites, storage: { usedBytes, limitBytes: STORAGE_LIMIT_BYTES } };
    },

    async invite(accountId, body) {
      await owner(accountId);
      const input = parse(CreateInviteSchema, body, 'That link cannot be made as it is.');
      const code = newToken();
      const invite = await repository.createInvite(
        accountId,
        input.purpose === 'join'
          ? { purpose: 'join', note: input.note, forAccountId: null }
          : { purpose: 'reset', note: '', forAccountId: input.accountId },
        digest(code),
      );
      if (!invite) throw new AuthError('not_found', 'There is no one in the family by that id.');
      return { invite, code };
    },

    async cancel(accountId, inviteId) {
      await owner(accountId);
      const parsed = InviteIdSchema.safeParse(inviteId);
      if (!parsed.success || !(await repository.cancelInvite(accountId, parsed.data)))
        throw new AuthError('not_found', 'No such link is waiting.');
    },
  };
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

let defaultService: FamilyService | undefined;

/** The service the routes use, built once on first use so `next build` needs no database. */
export function familyService(): FamilyService {
  defaultService ??= createFamilyService();
  return defaultService;
}
