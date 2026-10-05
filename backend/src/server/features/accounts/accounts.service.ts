import type { ZodType } from 'zod';
import { AccountError, type Issue } from './accounts.errors';
import { createAccountsRepository, type Account, type AccountsRepository } from './accounts.repository';
import { UpdateAccountSchema } from './accounts.schemas';

/**
 * The work of the accounts feature: read the current account, change its
 * name or its time zone. Knows nothing about HTTP; the route decides status
 * codes and whose request this is. Every method is async so that a refusal
 * is always a rejection, never a throw.
 */
export interface AccountsService {
  get(accountId: string): Promise<Account>;
  update(accountId: string, body: unknown): Promise<Account>;
}

export function createAccountsService(
  repository: AccountsRepository = createAccountsRepository(),
): AccountsService {
  return {
    async get(accountId) {
      const account = await repository.get(accountId);
      if (!account) throw notFound();
      return account;
    },

    async update(accountId, body) {
      const input = parse(UpdateAccountSchema, body, (issues) =>
        issues.length > 0 && issues.every((issue) => issue.path === 'timeZone')
          ? 'That time zone cannot be saved as it is.'
          : 'That name cannot be saved as it is.',
      );
      const account = await repository.update(accountId, input);
      if (!account) throw notFound();
      return account;
    },
  };
}

function notFound(): AccountError {
  return new AccountError('not_found', 'No such account.');
}

function parse<T>(schema: ZodType<T>, input: unknown, message: (issues: Issue[]) => string): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issues: Issue[] = parsed.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  throw new AccountError('invalid', message(issues), issues);
}

let defaultService: AccountsService | undefined;

/** The service the route uses, built once on first use so `next build` needs no database. */
export function accountsService(): AccountsService {
  defaultService ??= createAccountsService();
  return defaultService;
}
