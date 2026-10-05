import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BeatError } from './beats.errors';
import type { BeatsRepository, StoryBeat } from './beats.repository';
import { beatsService, createBeatsService } from './beats.service';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const SCENE = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

const beat: StoryBeat = {
  id: '9c8b7a6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d',
  storyId: STORY,
  beat: 'catalyst',
  note: 'The cyclone.',
  sceneId: null,
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};

function fakeRepository() {
  return {
    list: vi.fn<BeatsRepository['list']>(),
    storyExists: vi.fn<BeatsRepository['storyExists']>(),
    save: vi.fn<BeatsRepository['save']>(),
    remove: vi.fn<BeatsRepository['remove']>(),
  };
}

async function failure(promise: Promise<unknown>): Promise<BeatError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(BeatError);
    return error as BeatError;
  }
  throw new Error('expected the call to fail');
}

const BAD_IDS = ['7', "' OR 1=1 --", undefined, 42, STORY.slice(1), { id: STORY }];
const BAD_BEATS = ['', 'Catalyst', 'inciting_incident', 7, null, undefined, "catalyst'; --"];

describe('beats service', () => {
  let repo: ReturnType<typeof fakeRepository>;
  let service: ReturnType<typeof createBeatsService>;

  beforeEach(() => {
    repo = fakeRepository();
    service = createBeatsService(repo);
  });

  describe('list', () => {
    it('lists the beats without asking whether the story exists', async () => {
      repo.list.mockResolvedValue([beat]);
      expect(await service.list(ACCOUNT, STORY)).toEqual([beat]);
      expect(repo.list).toHaveBeenCalledWith(ACCOUNT, STORY);
      expect(repo.storyExists).not.toHaveBeenCalled();
    });

    it('returns an empty sheet when the story exists and nothing has been written yet', async () => {
      repo.list.mockResolvedValue([]);
      repo.storyExists.mockResolvedValue(true);
      expect(await service.list(ACCOUNT, STORY)).toEqual([]);
      expect(repo.storyExists).toHaveBeenCalledWith(ACCOUNT, STORY);
    });

    it('says no such story when the sheet is empty because the story is not there, or the id is malformed', async () => {
      repo.list.mockResolvedValue([]);
      repo.storyExists.mockResolvedValue(false);
      expect((await failure(service.list(ACCOUNT, STORY))).message).toBe('No such story.');
      for (const bad of BAD_IDS) expect((await failure(service.list(ACCOUNT, bad))).code).toBe('not_found');
      expect(repo.list).toHaveBeenCalledTimes(1);
    });
  });

  describe('save', () => {
    it('validates and saves the fields given', async () => {
      repo.save.mockResolvedValue(beat);
      expect(await service.save(ACCOUNT, STORY, 'catalyst', { note: 'The cyclone.' })).toEqual(beat);
      expect(repo.save).toHaveBeenCalledWith(ACCOUNT, STORY, 'catalyst', { note: 'The cyclone.' });
      await service.save(ACCOUNT, STORY, 'finale', { sceneId: SCENE });
      expect(repo.save).toHaveBeenLastCalledWith(ACCOUNT, STORY, 'finale', { sceneId: SCENE });
      await service.save(ACCOUNT, STORY, 'finale', { sceneId: null });
      expect(repo.save).toHaveBeenLastCalledWith(ACCOUNT, STORY, 'finale', { sceneId: null });
    });

    it('refuses bad input with the issues named, without touching the database', async () => {
      const error = await failure(service.save(ACCOUNT, STORY, 'catalyst', { note: 7, extra: 1 }));
      expect(error.code).toBe('invalid');
      expect(error.message).toBe('That beat cannot be saved as it is.');
      expect(error.issues.map((i) => i.path).sort()).toEqual(['', 'note']);
      expect((await failure(service.save(ACCOUNT, STORY, 'catalyst', {}))).issues[0]?.message).toBe(
        'Nothing to save.',
      );
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('says no such story when the repository found none, or the id is malformed', async () => {
      repo.save.mockResolvedValue(null);
      expect((await failure(service.save(ACCOUNT, STORY, 'catalyst', { note: 'x' }))).message).toBe(
        'No such story.',
      );
      for (const bad of BAD_IDS) {
        expect((await failure(service.save(ACCOUNT, bad, 'catalyst', { note: 'x' }))).code).toBe('not_found');
      }
      expect(repo.save).toHaveBeenCalledTimes(1);
    });

    it('says no such beat for a key off the list, before any query', async () => {
      for (const bad of BAD_BEATS) {
        const error = await failure(service.save(ACCOUNT, STORY, bad, { note: 'x' }));
        expect(error.code, String(bad)).toBe('not_found');
        expect(error.message).toBe('No such beat.');
      }
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('lets the repository’s own refusal through (a scene not in this story)', async () => {
      const refusal = new BeatError('scene_not_found', 'That scene is not in this story.');
      repo.save.mockRejectedValue(refusal);
      await expect(service.save(ACCOUNT, STORY, 'catalyst', { sceneId: SCENE })).rejects.toBe(refusal);
    });
  });

  describe('remove', () => {
    it('resolves when a row was deleted', async () => {
      repo.remove.mockResolvedValue(true);
      await expect(service.remove(ACCOUNT, STORY, 'catalyst')).resolves.toBeUndefined();
      expect(repo.remove).toHaveBeenCalledWith(ACCOUNT, STORY, 'catalyst');
    });

    it('says no such beat when nothing was deleted, the key is off the list, or the story id is malformed', async () => {
      repo.remove.mockResolvedValue(false);
      expect((await failure(service.remove(ACCOUNT, STORY, 'catalyst'))).message).toBe('No such beat.');
      for (const bad of BAD_BEATS)
        expect((await failure(service.remove(ACCOUNT, STORY, bad))).code).toBe('not_found');
      for (const bad of BAD_IDS)
        expect((await failure(service.remove(ACCOUNT, bad, 'catalyst'))).message).toBe('No such story.');
      expect(repo.remove).toHaveBeenCalledTimes(1);
    });
  });

  it('builds the default service once, on first use', () => {
    const first = beatsService();
    expect(beatsService()).toBe(first);
    expect(typeof first.list).toBe('function');
  });
});
