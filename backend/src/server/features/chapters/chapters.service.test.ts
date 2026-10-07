import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChapterError } from './chapters.errors';
import type { Chapter, ChaptersRepository, ManuscriptChapter } from './chapters.repository';
import { chaptersService, createChaptersService } from './chapters.service';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const OTHER = '9c8b7a6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d';

const chapter: Chapter = {
  id: ID,
  storyId: STORY,
  position: 1,
  title: 'One',
  summary: '',
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};
const manuscript: ManuscriptChapter[] = [{ ...chapter, scenes: [], wordCount: 0 }];

function fakeRepository() {
  return {
    manuscript: vi.fn<ChaptersRepository['manuscript']>(),
    prose: vi.fn<ChaptersRepository['prose']>(),
    storyExists: vi.fn<ChaptersRepository['storyExists']>(),
    get: vi.fn<ChaptersRepository['get']>(),
    create: vi.fn<ChaptersRepository['create']>(),
    update: vi.fn<ChaptersRepository['update']>(),
    remove: vi.fn<ChaptersRepository['remove']>(),
    reorder: vi.fn<ChaptersRepository['reorder']>(),
  };
}

async function failure(promise: Promise<unknown>): Promise<ChapterError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ChapterError);
    return error as ChapterError;
  }
  throw new Error('expected the call to fail');
}

const BAD_IDS = ['7', "' OR 1=1 --", undefined, 42, STORY.slice(1), { id: STORY }];

describe('chapters service', () => {
  let repo: ReturnType<typeof fakeRepository>;
  let service: ReturnType<typeof createChaptersService>;

  beforeEach(() => {
    repo = fakeRepository();
    service = createChaptersService(repo);
  });

  describe('manuscript', () => {
    it('returns the manuscript without asking whether the story exists', async () => {
      repo.manuscript.mockResolvedValue(manuscript);
      expect(await service.manuscript(ACCOUNT, STORY)).toEqual(manuscript);
      expect(repo.manuscript).toHaveBeenCalledWith(ACCOUNT, STORY);
      expect(repo.storyExists).not.toHaveBeenCalled();
    });

    it('returns an empty manuscript when the story exists and has no chapters yet', async () => {
      repo.manuscript.mockResolvedValue([]);
      repo.storyExists.mockResolvedValue(true);
      expect(await service.manuscript(ACCOUNT, STORY)).toEqual([]);
      expect(repo.storyExists).toHaveBeenCalledWith(ACCOUNT, STORY);
    });

    it('says no such story when the manuscript is empty because the story is not there', async () => {
      repo.manuscript.mockResolvedValue([]);
      repo.storyExists.mockResolvedValue(false);
      const error = await failure(service.manuscript(ACCOUNT, STORY));
      expect(error.code).toBe('not_found');
      expect(error.message).toBe('No such story.');
    });

    it('treats a malformed story id as no such story, without asking the database', async () => {
      for (const bad of BAD_IDS) {
        const error = await failure(service.manuscript(ACCOUNT, bad));
        expect(error.code, String(bad)).toBe('not_found');
        expect(error.message).toBe('No such story.');
      }
      expect(repo.manuscript).not.toHaveBeenCalled();
    });
  });

  describe('prose', () => {
    const prose = [
      {
        id: ID,
        position: 1,
        title: 'One',
        scenes: [{ id: OTHER, position: 1, title: '', body: 'It began.' }],
      },
    ];

    it('returns the book with its prose without asking whether the story exists', async () => {
      repo.prose.mockResolvedValue(prose);
      expect(await service.prose(ACCOUNT, STORY)).toEqual(prose);
      expect(repo.prose).toHaveBeenCalledWith(ACCOUNT, STORY);
      expect(repo.storyExists).not.toHaveBeenCalled();
    });

    it('returns an empty book when the story exists and has no chapters yet', async () => {
      repo.prose.mockResolvedValue([]);
      repo.storyExists.mockResolvedValue(true);
      expect(await service.prose(ACCOUNT, STORY)).toEqual([]);
      expect(repo.storyExists).toHaveBeenCalledWith(ACCOUNT, STORY);
    });

    it('says no such story when the book is empty because the story is not there', async () => {
      repo.prose.mockResolvedValue([]);
      repo.storyExists.mockResolvedValue(false);
      const error = await failure(service.prose(ACCOUNT, STORY));
      expect(error.code).toBe('not_found');
      expect(error.message).toBe('No such story.');
    });

    it('treats a malformed story id as no such story, without asking the database', async () => {
      for (const bad of BAD_IDS) {
        const error = await failure(service.prose(ACCOUNT, bad));
        expect(error.code, String(bad)).toBe('not_found');
      }
      expect(repo.prose).not.toHaveBeenCalled();
      expect(repo.storyExists).not.toHaveBeenCalled();
    });
  });

  describe('get', () => {
    it('returns the chapter', async () => {
      repo.get.mockResolvedValue(chapter);
      expect(await service.get(ACCOUNT, ID)).toEqual(chapter);
      expect(repo.get).toHaveBeenCalledWith(ACCOUNT, ID);
    });

    it('says no such chapter for a missing or malformed id', async () => {
      repo.get.mockResolvedValue(null);
      expect((await failure(service.get(ACCOUNT, ID))).message).toBe('No such chapter.');
      for (const bad of BAD_IDS) expect((await failure(service.get(ACCOUNT, bad))).code).toBe('not_found');
      expect(repo.get).toHaveBeenCalledTimes(1);
    });
  });

  describe('create', () => {
    it('validates, fills the defaults, and appends to the story', async () => {
      repo.create.mockResolvedValue(chapter);
      expect(await service.create(ACCOUNT, STORY, { title: '  One ' })).toEqual(chapter);
      expect(repo.create).toHaveBeenCalledWith(ACCOUNT, STORY, { title: 'One', summary: '' });
    });

    it('refuses bad input with the issues named, without touching the database', async () => {
      const error = await failure(service.create(ACCOUNT, STORY, { title: 7, extra: 1 }));
      expect(error.code).toBe('invalid');
      expect(error.message).toBe('That chapter cannot be saved as it is.');
      expect(error.issues.map((i) => i.path).sort()).toEqual(['', 'title']);
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('says no such story when the repository found none, or the id is malformed', async () => {
      repo.create.mockResolvedValue(null);
      const error = await failure(service.create(ACCOUNT, STORY, {}));
      expect(error.code).toBe('not_found');
      expect(error.message).toBe('No such story.');
      for (const bad of BAD_IDS)
        expect((await failure(service.create(ACCOUNT, bad, {}))).code).toBe('not_found');
      expect(repo.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('update', () => {
    it('validates the patch and returns the chapter as saved', async () => {
      repo.update.mockResolvedValue({ ...chapter, title: 'New' });
      expect(await service.update(ACCOUNT, ID, { title: 'New' })).toMatchObject({ title: 'New' });
      expect(repo.update).toHaveBeenCalledWith(ACCOUNT, ID, { title: 'New' });
    });

    it('refuses an empty or wrong patch before any query', async () => {
      expect((await failure(service.update(ACCOUNT, ID, {}))).issues[0]?.message).toBe('Nothing to change.');
      expect((await failure(service.update(ACCOUNT, ID, { position: 3 }))).code).toBe('invalid');
      expect((await failure(service.update(ACCOUNT, ID, 'title'))).code).toBe('invalid');
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('says no such chapter when nothing was updated, or the id is malformed', async () => {
      repo.update.mockResolvedValue(null);
      expect((await failure(service.update(ACCOUNT, ID, { title: 'T' }))).code).toBe('not_found');
      for (const bad of BAD_IDS)
        expect((await failure(service.update(ACCOUNT, bad, { title: 'T' }))).code).toBe('not_found');
      expect(repo.update).toHaveBeenCalledTimes(1);
    });
  });

  describe('remove', () => {
    it('resolves when a row was deleted', async () => {
      repo.remove.mockResolvedValue(true);
      await expect(service.remove(ACCOUNT, ID)).resolves.toBeUndefined();
      expect(repo.remove).toHaveBeenCalledWith(ACCOUNT, ID);
    });

    it('says no such chapter when nothing was deleted, or the id is malformed', async () => {
      repo.remove.mockResolvedValue(false);
      expect((await failure(service.remove(ACCOUNT, ID))).code).toBe('not_found');
      for (const bad of BAD_IDS) expect((await failure(service.remove(ACCOUNT, bad))).code).toBe('not_found');
      expect(repo.remove).toHaveBeenCalledTimes(1);
    });
  });

  describe('reorder', () => {
    it('renumbers and returns the manuscript in its new order', async () => {
      repo.reorder.mockResolvedValue(2);
      repo.manuscript.mockResolvedValue(manuscript);
      expect(await service.reorder(ACCOUNT, STORY, { order: [OTHER, ID] })).toEqual(manuscript);
      expect(repo.reorder).toHaveBeenCalledWith(ACCOUNT, STORY, [OTHER, ID]);
      expect(repo.storyExists).not.toHaveBeenCalled();
    });

    it('refuses a bad list before any query', async () => {
      expect((await failure(service.reorder(ACCOUNT, STORY, { order: [] }))).code).toBe('invalid');
      expect((await failure(service.reorder(ACCOUNT, STORY, { order: ['x'] }))).code).toBe('invalid');
      expect((await failure(service.reorder(ACCOUNT, STORY, [ID]))).code).toBe('invalid');
      expect((await failure(service.reorder(ACCOUNT, STORY, {}))).message).toBe(
        'That order cannot be used as it is.',
      );
      expect(repo.reorder).not.toHaveBeenCalled();
    });

    it('says the list must name every chapter once when fewer rows changed and the story exists', async () => {
      repo.reorder.mockResolvedValue(0);
      repo.storyExists.mockResolvedValue(true);
      const error = await failure(service.reorder(ACCOUNT, STORY, { order: [ID, OTHER] }));
      expect(error.code).toBe('invalid');
      expect(error.issues).toEqual([
        { path: 'order', message: 'The order must name every chapter of this story exactly once.' },
      ]);
      expect(repo.manuscript).not.toHaveBeenCalled();
    });

    it('says no such story when nothing changed because the story is not there, or the id is malformed', async () => {
      repo.reorder.mockResolvedValue(0);
      repo.storyExists.mockResolvedValue(false);
      expect((await failure(service.reorder(ACCOUNT, STORY, { order: [ID] }))).message).toBe(
        'No such story.',
      );
      for (const bad of BAD_IDS)
        expect((await failure(service.reorder(ACCOUNT, bad, { order: [ID] }))).code).toBe('not_found');
      expect(repo.reorder).toHaveBeenCalledTimes(1);
    });
  });

  it('builds the default service once, on first use', () => {
    const first = chaptersService();
    expect(chaptersService()).toBe(first);
    expect(typeof first.manuscript).toBe('function');
  });
});
