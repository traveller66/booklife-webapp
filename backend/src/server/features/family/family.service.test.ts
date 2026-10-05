import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthError } from '../auth/auth.errors';
import { digest, TOKEN_SHAPE } from '../auth/auth.secrets';
import type { FamilyRepository, PendingInvite } from './family.repository';
import { createFamilyService, familyService, STORAGE_LIMIT_BYTES } from './family.service';

const OWNER = '00000000-0000-4000-8000-000000000001';
const MUM = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const INVITE = '8b5e4d2f-3a4c-4d6e-9f0a-1b2c3d4e5f6a';

const pending: PendingInvite = {
  id: INVITE,
  purpose: 'join',
  note: 'for Mum',
  forAccountId: null,
  forName: null,
  expiresAt: '2026-10-12T09:00:00.000Z',
  createdAt: '2026-10-05T09:00:00.000Z',
};

function fakeRepository(owner = true) {
  return {
    isOwner: vi.fn<FamilyRepository['isOwner']>().mockResolvedValue(owner),
    members: vi.fn<FamilyRepository['members']>().mockResolvedValue([]),
    pendingInvites: vi.fn<FamilyRepository['pendingInvites']>().mockResolvedValue([pending]),
    createInvite: vi.fn<FamilyRepository['createInvite']>().mockResolvedValue(pending),
    cancelInvite: vi.fn<FamilyRepository['cancelInvite']>().mockResolvedValue(true),
    storageBytes: vi.fn<FamilyRepository['storageBytes']>().mockResolvedValue(9_000_000),
  };
}

async function failure(promise: Promise<unknown>): Promise<AuthError> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(AuthError);
  return error as AuthError;
}

describe('family service', () => {
  let repo: ReturnType<typeof fakeRepository>;

  beforeEach(() => {
    repo = fakeRepository();
  });

  it('shows the owner the family, the links waiting, and the storage used of the free 0.5 GB', async () => {
    const family = await createFamilyService(repo).get(OWNER);
    expect(family).toEqual({
      members: [],
      invites: [pending],
      storage: { usedBytes: 9_000_000, limitBytes: STORAGE_LIMIT_BYTES },
    });
    expect(STORAGE_LIMIT_BYTES).toBe(512 * 1024 * 1024);
    expect(repo.pendingInvites).toHaveBeenCalledWith(OWNER);
  });

  it('makes a join link with its note, handing back the code once and storing only its hash', async () => {
    const { invite, code } = await createFamilyService(repo).invite(OWNER, {
      purpose: 'join',
      note: ' for Mum ',
    });
    expect(invite).toEqual(pending);
    expect(code).toMatch(TOKEN_SHAPE);
    expect(repo.createInvite).toHaveBeenCalledWith(
      OWNER,
      { purpose: 'join', note: 'for Mum', forAccountId: null },
      digest(code),
    );
  });

  it('makes a reset link for one person, and says when there is no such person', async () => {
    const service = createFamilyService(repo);
    await service.invite(OWNER, { purpose: 'reset', accountId: MUM });
    expect(repo.createInvite.mock.calls[0]![1]).toEqual({ purpose: 'reset', note: '', forAccountId: MUM });
    repo.createInvite.mockResolvedValueOnce(null);
    expect((await failure(service.invite(OWNER, { purpose: 'reset', accountId: MUM }))).code).toBe(
      'not_found',
    );
    expect((await failure(service.invite(OWNER, { purpose: 'admin' }))).code).toBe('invalid');
  });

  it('cancels a waiting link, and says when there is none by that id', async () => {
    const service = createFamilyService(repo);
    await service.cancel(OWNER, INVITE);
    expect(repo.cancelInvite).toHaveBeenCalledWith(OWNER, INVITE);
    repo.cancelInvite.mockResolvedValueOnce(false);
    expect((await failure(service.cancel(OWNER, INVITE))).code).toBe('not_found');
    expect((await failure(service.cancel(OWNER, '../x'))).code).toBe('not_found');
    expect(repo.cancelInvite).toHaveBeenCalledTimes(2);
  });

  it('tells anyone but the owner it is not theirs, before reading or making anything', async () => {
    repo = fakeRepository(false);
    const service = createFamilyService(repo);
    for (const attempt of [
      service.get(MUM),
      service.invite(MUM, { purpose: 'join' }),
      service.cancel(MUM, INVITE),
    ]) {
      const error = await failure(attempt);
      expect(error.code).toBe('forbidden');
    }
    expect(repo.members).not.toHaveBeenCalled();
    expect(repo.createInvite).not.toHaveBeenCalled();
    expect(repo.cancelInvite).not.toHaveBeenCalled();
  });

  it('builds the routes’ service once, on first use', () => {
    expect(familyService()).toBe(familyService());
  });
});
