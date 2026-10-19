import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StoryError } from './stories.errors';
import type { StoriesRepository, Story } from './stories.repository';
import { createStoriesService, storiesService } from './stories.service';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

const story: Story = {
  id: ID,
  worldId: null,
  title: 'Mist',
  kind: 'novel',
  status: 'idea',
  synopsis: '',
  targetWords: null,
  chapterCount: 0,
  wordCount: 0,
  archivedAt: null,
  createdAt: '2026-10-03T20:00:00.000Z',
  updatedAt: '2026-10-03T20:00:00.000Z',
};

function fakeRepository() {
  return {
    list: vi.fn<StoriesRepository['list']>(),
    get: vi.fn<StoriesRepository['get']>(),
    create: vi.fn<StoriesRepository['create']>(),
    update: vi.fn<StoriesRepository['update']>(),
    remove: vi.fn<StoriesRepository['remove']>(),
  };
}

async function failure(promise: Promise<unknown>): Promise<StoryError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(StoryError);
    return error as StoryError;
  }
  throw new Error('expected the call to fail');
}

describe('stories service', () => {
  let repo: ReturnType<typeof fakeRepository>;
  let service: ReturnType<typeof createStoriesService>;

  beforeEach(() => {
    repo = fakeRepository();
    service = createStoriesService(repo);
  });

  describe('list', () => {
    it('lists the shelf by default and the archive on request', async () => {
      repo.list.mockResolvedValue([story]);
      expect(await service.list(ACCOUNT, {})).toEqual([story]);
      expect(repo.list).toHaveBeenLastCalledWith(ACCOUNT, false);
      await service.list(ACCOUNT, { archived: 'true' });
      expect(repo.list).toHaveBeenLastCalledWith(ACCOUNT, true);
    });

    it('refuses a query it does not understand, without touching the database', async () => {
      const error = await failure(service.list(ACCOUNT, { archived: 'maybe' }));
      expect(error.code).toBe('invalid');
      expect(error.issues[0]?.path).toBe('archived');
      expect(repo.list).not.toHaveBeenCalled();
    });
  });

  describe('get', () => {
    it('returns the story', async () => {
      repo.get.mockResolvedValue(story);
      expect(await service.get(ACCOUNT, ID)).toEqual(story);
      expect(repo.get).toHaveBeenCalledWith(ACCOUNT, ID);
    });

    it('says not found when there is no such story', async () => {
      repo.get.mockResolvedValue(null);
      const error = await failure(service.get(ACCOUNT, ID));
      expect(error.code).toBe('not_found');
      expect(error.message).toBe('No such story.');
    });

    it('treats a malformed id as an address nothing lives at, without asking the database', async () => {
      for (const bad of ['7', "' OR 1=1 --", undefined, 42, ID.toUpperCase().slice(1)]) {
        const error = await failure(service.get(ACCOUNT, bad));
        expect(error.code, String(bad)).toBe('not_found');
      }
      expect(repo.get).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('validates, fills defaults, and saves', async () => {
      repo.create.mockResolvedValue(story);
      expect(await service.create(ACCOUNT, { title: '  Mist ' })).toEqual(story);
      expect(repo.create).toHaveBeenCalledWith(ACCOUNT, {
        title: 'Mist',
        kind: 'novel',
        status: 'idea',
        synopsis: '',
        worldId: null,
        targetWords: null,
      });
    });

    it('refuses bad input with the issues named, without touching the database', async () => {
      const error = await failure(service.create(ACCOUNT, { title: '', kind: 'poem', extra: 1 }));
      expect(error.code).toBe('invalid');
      expect(error.message).toBe('That story cannot be saved as it is.');
      expect(error.issues.map((i) => i.path).sort()).toEqual(['', 'kind', 'title']);
      expect(error.issues.find((i) => i.path === 'title')?.message).toBe('A story needs a title.');
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('lets the repository’s own errors through unchanged', async () => {
      repo.create.mockRejectedValue(new StoryError('world_not_found', 'That world does not exist.'));
      const error = await failure(service.create(ACCOUNT, { title: 'T', worldId: ID }));
      expect(error.code).toBe('world_not_found');
      repo.create.mockRejectedValue(new Error('connection refused'));
      await expect(service.create(ACCOUNT, { title: 'T' })).rejects.toThrow('connection refused');
    });
  });

  describe('update', () => {
    it('validates the change and applies it', async () => {
      const renamed = { ...story, title: 'Mist and Light' };
      repo.update.mockResolvedValue(renamed);
      expect(await service.update(ACCOUNT, ID, { title: 'Mist and Light' })).toEqual(renamed);
      expect(repo.update).toHaveBeenCalledWith(ACCOUNT, ID, { title: 'Mist and Light' });
    });

    it('refuses an empty or bad change before looking anything up', async () => {
      expect((await failure(service.update(ACCOUNT, ID, {}))).issues[0]?.message).toBe('Nothing to change.');
      expect((await failure(service.update(ACCOUNT, ID, { archived: 'yes' }))).code).toBe('invalid');
      expect((await failure(service.update(ACCOUNT, ID, null))).code).toBe('invalid');
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('says not found for a missing or malformed id', async () => {
      repo.update.mockResolvedValue(null);
      expect((await failure(service.update(ACCOUNT, ID, { title: 'T' }))).code).toBe('not_found');
      expect((await failure(service.update(ACCOUNT, 'nope', { title: 'T' }))).code).toBe('not_found');
      expect(repo.update).toHaveBeenCalledTimes(1);
    });
  });

  describe('remove', () => {
    it('deletes, keeping the cast as sketches unless told otherwise', async () => {
      repo.remove.mockResolvedValue(true);
      await expect(service.remove(ACCOUNT, ID)).resolves.toBeUndefined();
      expect(repo.remove).toHaveBeenCalledWith(ACCOUNT, ID, 'keep');
      await service.remove(ACCOUNT, ID, {});
      expect(repo.remove).toHaveBeenLastCalledWith(ACCOUNT, ID, 'keep');
      await service.remove(ACCOUNT, ID, { characters: 'delete' });
      expect(repo.remove).toHaveBeenLastCalledWith(ACCOUNT, ID, 'delete');
    });

    it('refuses a choice it does not know, before touching the database', async () => {
      for (const bad of [
        { characters: 'burn' },
        { characters: '' },
        { cast: 'keep' },
        { characters: ['keep'] },
      ]) {
        const error = await failure(service.remove(ACCOUNT, ID, bad));
        expect(error.code, JSON.stringify(bad)).toBe('invalid');
        expect(error.message).toBe('That is not a way to delete a story.');
      }
      expect(repo.remove).not.toHaveBeenCalled();
    });

    it('says not found when nothing was there, or the id is malformed', async () => {
      repo.remove.mockResolvedValue(false);
      expect((await failure(service.remove(ACCOUNT, ID))).code).toBe('not_found');
      expect((await failure(service.remove(ACCOUNT, '../stories'))).code).toBe('not_found');
      expect(repo.remove).toHaveBeenCalledTimes(1);
    });
  });
});

describe('storiesService (the shared instance)', () => {
  it('is built once, lazily, and needs no database to exist', () => {
    // No DATABASE_URL is set in tests (see src/test/setup.ts); building the
    // service must not touch it. Only a query would.
    const first = storiesService();
    expect(first).toBe(storiesService());
    expect(typeof first.list).toBe('function');
  });
});
