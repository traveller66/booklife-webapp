import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountError } from './accounts.errors';
import type { Account, AccountsRepository } from './accounts.repository';
import { accountsService, createAccountsService } from './accounts.service';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const account: Account = {
  id: ACCOUNT,
  displayName: 'Local writer',
  createdAt: '2026-10-03T20:00:00.000Z',
  updatedAt: '2026-10-03T20:00:00.000Z',
};

function fakeRepository() {
  return {
    get: vi.fn<AccountsRepository['get']>(),
    update: vi.fn<AccountsRepository['update']>(),
  };
}

async function failure(promise: Promise<unknown>): Promise<AccountError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AccountError);
    return error as AccountError;
  }
  throw new Error('expected the call to fail');
}

describe('accounts service', () => {
  let repo: ReturnType<typeof fakeRepository>;
  let service: ReturnType<typeof createAccountsService>;

  beforeEach(() => {
    repo = fakeRepository();
    service = createAccountsService(repo);
  });

  it('reads the account', async () => {
    repo.get.mockResolvedValue(account);
    expect(await service.get(ACCOUNT)).toEqual(account);
    expect(repo.get).toHaveBeenCalledWith(ACCOUNT);
  });

  it('says no such account when there is none', async () => {
    repo.get.mockResolvedValue(null);
    const error = await failure(service.get(ACCOUNT));
    expect(error.code).toBe('not_found');
    expect(error.message).toBe('No such account.');
  });

  it('validates the name, trims it, and saves it', async () => {
    repo.update.mockResolvedValue({ ...account, displayName: 'Natahlia' });
    expect(await service.update(ACCOUNT, { displayName: '  Natahlia ' })).toMatchObject({
      displayName: 'Natahlia',
    });
    expect(repo.update).toHaveBeenCalledWith(ACCOUNT, 'Natahlia');
  });

  it('refuses a bad name with the issue named, without touching the database', async () => {
    const empty = await failure(service.update(ACCOUNT, { displayName: '   ' }));
    expect(empty.code).toBe('invalid');
    expect(empty.message).toBe('That name cannot be saved as it is.');
    expect(empty.issues).toEqual([{ path: 'displayName', message: 'A name needs at least one letter.' }]);
    expect((await failure(service.update(ACCOUNT, {}))).code).toBe('invalid');
    expect((await failure(service.update(ACCOUNT, { displayName: 'N', extra: 1 }))).code).toBe('invalid');
    expect((await failure(service.update(ACCOUNT, 'Natahlia'))).code).toBe('invalid');
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('says no such account when nothing was updated', async () => {
    repo.update.mockResolvedValue(null);
    expect((await failure(service.update(ACCOUNT, { displayName: 'N' }))).code).toBe('not_found');
  });

  it('builds the default service once, on first use', () => {
    const first = accountsService();
    expect(accountsService()).toBe(first);
    expect(typeof first.get).toBe('function');
  });
});
