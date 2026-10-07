import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SceneError } from './scenes.errors';
import type { Scene, SceneSummary, ScenesRepository } from './scenes.repository';
import { createScenesService, scenesService } from './scenes.service';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const CHAPTER = '9c8b7a6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d';
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const OTHER = '1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a';

const scene: Scene = {
  id: ID,
  storyId: STORY,
  chapterId: CHAPTER,
  position: 1,
  title: 'The lane',
  summary: '',
  goal: '',
  location: '',
  povCharacterId: null,
  tension: null,
  status: null,
  wordCount: 2,
  body: 'She waited.',
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};
const summaries: SceneSummary[] = [
  Object.fromEntries(Object.entries(scene).filter(([key]) => key !== 'body')) as SceneSummary,
];

const blank = {
  title: '',
  summary: '',
  goal: '',
  location: '',
  povCharacterId: null,
  tension: null,
  status: null,
  body: '',
};

function fakeRepository() {
  return {
    list: vi.fn<ScenesRepository['list']>(),
    chapterExists: vi.fn<ScenesRepository['chapterExists']>(),
    get: vi.fn<ScenesRepository['get']>(),
    create: vi.fn<ScenesRepository['create']>(),
    update: vi.fn<ScenesRepository['update']>(),
    remove: vi.fn<ScenesRepository['remove']>(),
    reorder: vi.fn<ScenesRepository['reorder']>(),
  };
}

async function failure(promise: Promise<unknown>): Promise<SceneError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(SceneError);
    return error as SceneError;
  }
  throw new Error('expected the call to fail');
}

const BAD_IDS = ['7', "' OR 1=1 --", undefined, 42, ID.slice(1), { id: ID }];

describe('scenes service', () => {
  let repo: ReturnType<typeof fakeRepository>;
  let service: ReturnType<typeof createScenesService>;

  beforeEach(() => {
    repo = fakeRepository();
    service = createScenesService(repo);
  });

  describe('get', () => {
    it('returns the scene, prose included', async () => {
      repo.get.mockResolvedValue(scene);
      expect(await service.get(ACCOUNT, ID)).toEqual(scene);
      expect(repo.get).toHaveBeenCalledWith(ACCOUNT, ID);
    });

    it('says no such scene for a missing or malformed id', async () => {
      repo.get.mockResolvedValue(null);
      expect((await failure(service.get(ACCOUNT, ID))).message).toBe('No such scene.');
      for (const bad of BAD_IDS) expect((await failure(service.get(ACCOUNT, bad))).code).toBe('not_found');
      expect(repo.get).toHaveBeenCalledTimes(1);
    });
  });

  describe('create', () => {
    it('validates, fills the defaults, and appends to the chapter', async () => {
      repo.create.mockResolvedValue(scene);
      expect(await service.create(ACCOUNT, CHAPTER, { title: ' The lane ', tension: 2 })).toEqual(scene);
      expect(repo.create).toHaveBeenCalledWith(ACCOUNT, CHAPTER, { ...blank, title: 'The lane', tension: 2 });
    });

    it('refuses bad input with the issues named, without touching the database', async () => {
      const error = await failure(
        service.create(ACCOUNT, CHAPTER, { tension: 9, body: 7, status: 'Done', extra: 1 }),
      );
      expect(error.code).toBe('invalid');
      expect(error.message).toBe('That scene cannot be saved as it is.');
      expect(error.issues.map((i) => i.path).sort()).toEqual(['', 'body', 'status', 'tension']);
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('says no such chapter when the repository found none, or the id is malformed', async () => {
      repo.create.mockResolvedValue(null);
      const error = await failure(service.create(ACCOUNT, CHAPTER, {}));
      expect(error.code).toBe('not_found');
      expect(error.message).toBe('No such chapter.');
      for (const bad of BAD_IDS)
        expect((await failure(service.create(ACCOUNT, bad, {}))).code).toBe('not_found');
      expect(repo.create).toHaveBeenCalledTimes(1);
    });

    it('lets the repository’s own refusal through (a character not in this story)', async () => {
      const refusal = new SceneError('character_not_found', 'That character is not in this story.');
      repo.create.mockRejectedValue(refusal);
      await expect(service.create(ACCOUNT, CHAPTER, { povCharacterId: OTHER })).rejects.toBe(refusal);
    });
  });

  describe('update', () => {
    it('validates the patch and returns the scene as saved', async () => {
      repo.update.mockResolvedValue({ ...scene, body: 'More.', wordCount: 1 });
      expect(await service.update(ACCOUNT, ID, { body: 'More.' })).toMatchObject({
        body: 'More.',
        wordCount: 1,
      });
      expect(repo.update).toHaveBeenCalledWith(ACCOUNT, ID, { body: 'More.' });
    });

    it('passes a move through as it is', async () => {
      repo.update.mockResolvedValue({ ...scene, chapterId: OTHER });
      await service.update(ACCOUNT, ID, { chapterId: OTHER });
      expect(repo.update).toHaveBeenCalledWith(ACCOUNT, ID, { chapterId: OTHER });
    });

    it('refuses an empty or wrong patch before any query', async () => {
      expect((await failure(service.update(ACCOUNT, ID, {}))).issues[0]?.message).toBe('Nothing to change.');
      expect((await failure(service.update(ACCOUNT, ID, { position: 3 }))).code).toBe('invalid');
      expect((await failure(service.update(ACCOUNT, ID, { wordCount: 3 }))).code).toBe('invalid');
      expect((await failure(service.update(ACCOUNT, ID, 'body'))).message).toBe(
        'That change cannot be saved as it is.',
      );
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('says no such scene when nothing was updated, or the id is malformed', async () => {
      repo.update.mockResolvedValue(null);
      expect((await failure(service.update(ACCOUNT, ID, { title: 'T' }))).code).toBe('not_found');
      for (const bad of BAD_IDS)
        expect((await failure(service.update(ACCOUNT, bad, { title: 'T' }))).code).toBe('not_found');
      expect(repo.update).toHaveBeenCalledTimes(1);
    });

    it('lets the repository’s own refusal through (a chapter not in this story)', async () => {
      const refusal = new SceneError('chapter_not_found', 'That chapter is not in this story.');
      repo.update.mockRejectedValue(refusal);
      await expect(service.update(ACCOUNT, ID, { chapterId: OTHER })).rejects.toBe(refusal);
    });
  });

  describe('remove', () => {
    it('resolves when a row was deleted', async () => {
      repo.remove.mockResolvedValue(true);
      await expect(service.remove(ACCOUNT, ID)).resolves.toBeUndefined();
      expect(repo.remove).toHaveBeenCalledWith(ACCOUNT, ID);
    });

    it('says no such scene when nothing was deleted, or the id is malformed', async () => {
      repo.remove.mockResolvedValue(false);
      expect((await failure(service.remove(ACCOUNT, ID))).code).toBe('not_found');
      for (const bad of BAD_IDS) expect((await failure(service.remove(ACCOUNT, bad))).code).toBe('not_found');
      expect(repo.remove).toHaveBeenCalledTimes(1);
    });
  });

  describe('reorder', () => {
    it('renumbers and returns the chapter’s scenes in their new order', async () => {
      repo.reorder.mockResolvedValue(2);
      repo.list.mockResolvedValue(summaries);
      expect(await service.reorder(ACCOUNT, CHAPTER, { order: [OTHER, ID] })).toEqual(summaries);
      expect(repo.reorder).toHaveBeenCalledWith(ACCOUNT, CHAPTER, [OTHER, ID]);
      expect(repo.chapterExists).not.toHaveBeenCalled();
    });

    it('refuses a bad list before any query', async () => {
      expect((await failure(service.reorder(ACCOUNT, CHAPTER, { order: [] }))).code).toBe('invalid');
      expect((await failure(service.reorder(ACCOUNT, CHAPTER, { order: ['x'] }))).code).toBe('invalid');
      expect((await failure(service.reorder(ACCOUNT, CHAPTER, {}))).message).toBe(
        'That order cannot be used as it is.',
      );
      expect(repo.reorder).not.toHaveBeenCalled();
    });

    it('says the list must name every scene once when fewer rows changed and the chapter exists', async () => {
      repo.reorder.mockResolvedValue(1);
      repo.chapterExists.mockResolvedValue(true);
      const error = await failure(service.reorder(ACCOUNT, CHAPTER, { order: [ID, OTHER] }));
      expect(error.code).toBe('invalid');
      expect(error.issues).toEqual([
        { path: 'order', message: 'The order must name every scene of this chapter exactly once.' },
      ]);
      expect(repo.list).not.toHaveBeenCalled();
    });

    it('says no such chapter when nothing changed because the chapter is not there, or the id is malformed', async () => {
      repo.reorder.mockResolvedValue(0);
      repo.chapterExists.mockResolvedValue(false);
      expect((await failure(service.reorder(ACCOUNT, CHAPTER, { order: [ID] }))).message).toBe(
        'No such chapter.',
      );
      for (const bad of BAD_IDS)
        expect((await failure(service.reorder(ACCOUNT, bad, { order: [ID] }))).code).toBe('not_found');
      expect(repo.reorder).toHaveBeenCalledTimes(1);
    });
  });

  it('builds the default service once, on first use', () => {
    const first = scenesService();
    expect(scenesService()).toBe(first);
    expect(typeof first.get).toBe('function');
  });
});
