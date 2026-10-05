import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorldError } from './worlds.errors';
import type { StoryInWorld, World, WorldsRepository } from './worlds.repository';
import { createWorldsService, worldsService } from './worlds.service';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const ID = '3c9e1f2a-4b5d-4e6f-8a7b-9c0d1e2f3a4b';

const world: World = {
  id: ID,
  name: 'Earthsea',
  description: 'An archipelago.',
  rules: 'To know a thing’s true name is to hold power over it.',
  entryCount: 2,
  storyCount: 1,
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};
const stories: StoryInWorld[] = [
  { id: '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f', title: 'A Wizard', status: 'drafting', archived: false },
];

function fakeRepository() {
  return {
    list: vi.fn<WorldsRepository['list']>(),
    get: vi.fn<WorldsRepository['get']>(),
    stories: vi.fn<WorldsRepository['stories']>(),
    create: vi.fn<WorldsRepository['create']>(),
    update: vi.fn<WorldsRepository['update']>(),
    remove: vi.fn<WorldsRepository['remove']>(),
  };
}

async function failure(promise: Promise<unknown>): Promise<WorldError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(WorldError);
    return error as WorldError;
  }
  throw new Error('expected the call to fail');
}

describe('worlds service', () => {
  let repo: ReturnType<typeof fakeRepository>;
  let service: ReturnType<typeof createWorldsService>;

  beforeEach(() => {
    repo = fakeRepository();
    service = createWorldsService(repo);
  });

  it('lists the account’s worlds', async () => {
    repo.list.mockResolvedValue([world]);
    expect(await service.list(ACCOUNT)).toEqual([world]);
    expect(repo.list).toHaveBeenCalledWith(ACCOUNT);
  });

  describe('get', () => {
    it('returns the world and the stories set in it', async () => {
      repo.get.mockResolvedValue(world);
      repo.stories.mockResolvedValue(stories);
      expect(await service.get(ACCOUNT, ID)).toEqual({ world, stories });
      expect(repo.get).toHaveBeenCalledWith(ACCOUNT, ID);
      expect(repo.stories).toHaveBeenCalledWith(ACCOUNT, ID);
    });

    it('says no such world, without asking for its stories', async () => {
      repo.get.mockResolvedValue(null);
      const error = await failure(service.get(ACCOUNT, ID));
      expect(error.code).toBe('not_found');
      expect(error.message).toBe('No such world.');
      expect(repo.stories).not.toHaveBeenCalled();
    });

    it('treats a malformed id as an address nothing lives at, without asking the database', async () => {
      for (const bad of ['7', "' OR 1=1 --", undefined, 42, ID.slice(1), '../worlds']) {
        expect((await failure(service.get(ACCOUNT, bad))).code, String(bad)).toBe('not_found');
      }
      expect(repo.get).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('validates, fills defaults, and saves', async () => {
      repo.create.mockResolvedValue(world);
      expect(await service.create(ACCOUNT, { name: '  Earthsea ' })).toEqual(world);
      expect(repo.create).toHaveBeenCalledWith(ACCOUNT, { name: 'Earthsea', description: '', rules: '' });
    });

    it('refuses bad input with the issues named, without touching the database', async () => {
      const error = await failure(service.create(ACCOUNT, { name: '', rules: 7, extra: 1 }));
      expect(error.code).toBe('invalid');
      expect(error.message).toBe('That world cannot be saved as it is.');
      expect(error.issues.map((i) => i.path).sort()).toEqual(['', 'name', 'rules']);
      expect(error.issues.find((i) => i.path === 'name')?.message).toBe('A world needs a name.');
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('lets a database failure through unchanged', async () => {
      repo.create.mockRejectedValue(new Error('connection refused'));
      await expect(service.create(ACCOUNT, { name: 'W' })).rejects.toThrow('connection refused');
    });
  });

  describe('update', () => {
    it('validates the change and applies it', async () => {
      const renamed = { ...world, name: 'The Archipelago' };
      repo.update.mockResolvedValue(renamed);
      expect(await service.update(ACCOUNT, ID, { name: 'The Archipelago' })).toEqual(renamed);
      expect(repo.update).toHaveBeenCalledWith(ACCOUNT, ID, { name: 'The Archipelago' });
    });

    it('refuses an empty or bad change before looking anything up', async () => {
      expect((await failure(service.update(ACCOUNT, ID, {}))).issues[0]?.message).toBe('Nothing to change.');
      expect((await failure(service.update(ACCOUNT, ID, { name: 1 }))).code).toBe('invalid');
      expect((await failure(service.update(ACCOUNT, ID, null))).code).toBe('invalid');
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('says not found for a missing or malformed id', async () => {
      repo.update.mockResolvedValue(null);
      expect((await failure(service.update(ACCOUNT, ID, { name: 'W' }))).code).toBe('not_found');
      expect((await failure(service.update(ACCOUNT, 'nope', { name: 'W' }))).code).toBe('not_found');
      expect(repo.update).toHaveBeenCalledTimes(1);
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
      expect((await failure(service.remove(ACCOUNT, '../worlds'))).code).toBe('not_found');
      expect(repo.remove).toHaveBeenCalledTimes(1);
    });
  });
});

describe('worldsService (the shared instance)', () => {
  it('is built once, lazily, and needs no database to exist', () => {
    const first = worldsService();
    expect(first).toBe(worldsService());
    expect(typeof first.list).toBe('function');
  });
});
