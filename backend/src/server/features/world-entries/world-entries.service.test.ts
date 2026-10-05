import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EntryError } from './world-entries.errors';
import type { EntriesRepository, Entry, EntrySummary } from './world-entries.repository';
import { createEntriesService, entriesService } from './world-entries.service';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const WORLD = '3c9e1f2a-4b5d-4e6f-8a7b-9c0d1e2f3a4b';
const ID = '8d1e2f3a-4b5c-4d6e-9f0a-1b2c3d4e5f6a';
const PARENT = '9e2f3a4b-5c6d-4e7f-8a0b-2c3d4e5f6a7b';

const entry: Entry = {
  id: ID,
  worldId: WORLD,
  parentId: null,
  artAssetId: null,
  kind: 'location',
  name: 'Roke',
  summary: 'The isle of the wise.',
  body: '',
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};
/** What the list gives: the entry without its write-up. */
const summary: EntrySummary = {
  id: entry.id,
  worldId: entry.worldId,
  parentId: entry.parentId,
  artAssetId: entry.artAssetId,
  kind: entry.kind,
  name: entry.name,
  summary: entry.summary,
  createdAt: entry.createdAt,
  updatedAt: entry.updatedAt,
};

function fakeRepository() {
  return {
    list: vi.fn<EntriesRepository['list']>(),
    worldExists: vi.fn<EntriesRepository['worldExists']>(),
    get: vi.fn<EntriesRepository['get']>(),
    create: vi.fn<EntriesRepository['create']>(),
    update: vi.fn<EntriesRepository['update']>(),
    remove: vi.fn<EntriesRepository['remove']>(),
  };
}

async function failure(promise: Promise<unknown>): Promise<EntryError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(EntryError);
    return error as EntryError;
  }
  throw new Error('expected the call to fail');
}

describe('world-entries service', () => {
  let repo: ReturnType<typeof fakeRepository>;
  let service: ReturnType<typeof createEntriesService>;

  beforeEach(() => {
    repo = fakeRepository();
    service = createEntriesService(repo);
  });

  describe('list', () => {
    it('lists a world’s entries without asking whether the world exists', async () => {
      repo.list.mockResolvedValue([summary]);
      expect(await service.list(ACCOUNT, WORLD)).toEqual([summary]);
      expect(repo.list).toHaveBeenCalledWith(ACCOUNT, WORLD);
      expect(repo.worldExists).not.toHaveBeenCalled();
    });

    it('returns an empty world when it exists and holds nothing yet', async () => {
      repo.list.mockResolvedValue([]);
      repo.worldExists.mockResolvedValue(true);
      expect(await service.list(ACCOUNT, WORLD)).toEqual([]);
      expect(repo.worldExists).toHaveBeenCalledWith(ACCOUNT, WORLD);
    });

    it('says no such world when the list is empty because the world is not there', async () => {
      repo.list.mockResolvedValue([]);
      repo.worldExists.mockResolvedValue(false);
      const error = await failure(service.list(ACCOUNT, WORLD));
      expect(error.code).toBe('not_found');
      expect(error.message).toBe('No such world.');
    });

    it('treats a malformed world id as no such world, without asking the database', async () => {
      for (const bad of ['7', "' OR 1=1 --", undefined, 42, WORLD.slice(1)]) {
        const error = await failure(service.list(ACCOUNT, bad));
        expect(error.message, String(bad)).toBe('No such world.');
      }
      expect(repo.list).not.toHaveBeenCalled();
    });
  });

  describe('get', () => {
    it('returns the entry with its write-up', async () => {
      repo.get.mockResolvedValue(entry);
      expect(await service.get(ACCOUNT, ID)).toEqual(entry);
      expect(repo.get).toHaveBeenCalledWith(ACCOUNT, ID);
    });

    it('says not found for a missing or malformed id', async () => {
      repo.get.mockResolvedValue(null);
      expect((await failure(service.get(ACCOUNT, ID))).message).toBe('No such entry.');
      expect((await failure(service.get(ACCOUNT, '../entries'))).code).toBe('not_found');
      expect(repo.get).toHaveBeenCalledTimes(1);
    });
  });

  describe('create', () => {
    it('validates, fills defaults, and saves into the world', async () => {
      repo.create.mockResolvedValue(entry);
      expect(await service.create(ACCOUNT, WORLD, { name: ' Roke ', parentId: PARENT })).toEqual(entry);
      expect(repo.create).toHaveBeenCalledWith(ACCOUNT, WORLD, {
        kind: 'location',
        name: 'Roke',
        summary: '',
        body: '',
        parentId: PARENT,
        artAssetId: null,
      });
    });

    it('says no such world when the repository finds none', async () => {
      repo.create.mockResolvedValue(null);
      const error = await failure(service.create(ACCOUNT, WORLD, { name: 'Roke' }));
      expect(error.code).toBe('not_found');
      expect(error.message).toBe('No such world.');
    });

    it('refuses bad input with the issues named, without touching the database', async () => {
      const error = await failure(service.create(ACCOUNT, WORLD, { name: '', kind: 'scene', extra: 1 }));
      expect(error.code).toBe('invalid');
      expect(error.message).toBe('That entry cannot be saved as it is.');
      expect(error.issues.map((i) => i.path).sort()).toEqual(['', 'kind', 'name']);
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('says no such world for a malformed world id, before validating the body', async () => {
      const error = await failure(service.create(ACCOUNT, 'nope', { name: '' }));
      expect(error.message).toBe('No such world.');
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('lets the repository’s own refusals through unchanged', async () => {
      repo.create.mockRejectedValue(new EntryError('parent_not_found', 'That entry is not in this world.'));
      expect((await failure(service.create(ACCOUNT, WORLD, { name: 'N', parentId: PARENT }))).code).toBe(
        'parent_not_found',
      );
    });
  });

  describe('update', () => {
    it('validates the change and applies it, a move included', async () => {
      const moved = { ...entry, parentId: PARENT };
      repo.update.mockResolvedValue(moved);
      expect(await service.update(ACCOUNT, ID, { parentId: PARENT })).toEqual(moved);
      expect(repo.update).toHaveBeenCalledWith(ACCOUNT, ID, { parentId: PARENT });
    });

    it('refuses an empty or bad change before looking anything up', async () => {
      expect((await failure(service.update(ACCOUNT, ID, {}))).issues[0]?.message).toBe('Nothing to change.');
      expect((await failure(service.update(ACCOUNT, ID, { kind: 'scene' }))).code).toBe('invalid');
      expect((await failure(service.update(ACCOUNT, ID, { parentId: 'top' }))).code).toBe('invalid');
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('says not found for a missing or malformed id', async () => {
      repo.update.mockResolvedValue(null);
      expect((await failure(service.update(ACCOUNT, ID, { name: 'N' }))).message).toBe('No such entry.');
      expect((await failure(service.update(ACCOUNT, 'nope', { name: 'N' }))).code).toBe('not_found');
      expect(repo.update).toHaveBeenCalledTimes(1);
    });

    it('lets a loop refusal through unchanged', async () => {
      repo.update.mockRejectedValue(new EntryError('loop', 'An entry cannot sit inside itself.'));
      expect((await failure(service.update(ACCOUNT, ID, { parentId: PARENT }))).code).toBe('loop');
    });
  });

  describe('remove', () => {
    it('deletes', async () => {
      repo.remove.mockResolvedValue(true);
      await expect(service.remove(ACCOUNT, ID)).resolves.toBeUndefined();
      expect(repo.remove).toHaveBeenCalledWith(ACCOUNT, ID);
    });

    it('says not found when nothing was there, or the id is malformed', async () => {
      repo.remove.mockResolvedValue(false);
      expect((await failure(service.remove(ACCOUNT, ID))).code).toBe('not_found');
      expect((await failure(service.remove(ACCOUNT, 7))).code).toBe('not_found');
      expect(repo.remove).toHaveBeenCalledTimes(1);
    });
  });
});

describe('entriesService (the shared instance)', () => {
  it('is built once, lazily, and needs no database to exist', () => {
    const first = entriesService();
    expect(first).toBe(entriesService());
    expect(typeof first.list).toBe('function');
  });
});
