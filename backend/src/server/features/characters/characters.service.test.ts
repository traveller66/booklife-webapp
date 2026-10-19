import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CharacterError } from './characters.errors';
import type { Character, CharactersRepository, CharacterSummary } from './characters.repository';
import { charactersService, createCharactersService } from './characters.service';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

const BLANK = {
  traits: '',
  backstory: '',
  arc: '',
  notes: '',
  tagline: '',
  appearance: '',
  voice: '',
  wants: '',
  fears: '',
  wound: '',
  secret: '',
};

const character: Character = {
  id: ID,
  storyId: STORY,
  storyTitle: 'Mist',
  name: 'Wren',
  role: 'protagonist',
  ...BLANK,
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};

const summary: CharacterSummary = {
  id: ID,
  storyId: STORY,
  storyTitle: 'Mist',
  storyArchived: false,
  name: 'Wren',
  role: 'protagonist',
  tagline: '',
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};

function fakeRepository() {
  return {
    list: vi.fn<CharactersRepository['list']>(),
    listAll: vi.fn<CharactersRepository['listAll']>(),
    storyExists: vi.fn<CharactersRepository['storyExists']>(),
    get: vi.fn<CharactersRepository['get']>(),
    create: vi.fn<CharactersRepository['create']>(),
    update: vi.fn<CharactersRepository['update']>(),
    remove: vi.fn<CharactersRepository['remove']>(),
  };
}

async function failure(promise: Promise<unknown>): Promise<CharacterError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(CharacterError);
    return error as CharacterError;
  }
  throw new Error('expected the call to fail');
}

describe('characters service', () => {
  let repo: ReturnType<typeof fakeRepository>;
  let service: ReturnType<typeof createCharactersService>;

  beforeEach(() => {
    repo = fakeRepository();
    service = createCharactersService(repo);
  });

  describe('list', () => {
    it('lists the cast of a story without asking whether the story exists', async () => {
      repo.list.mockResolvedValue([character]);
      expect(await service.list(ACCOUNT, STORY)).toEqual([character]);
      expect(repo.list).toHaveBeenCalledWith(ACCOUNT, STORY);
      expect(repo.storyExists).not.toHaveBeenCalled();
    });

    it('returns an empty cast when the story exists and has no characters yet', async () => {
      repo.list.mockResolvedValue([]);
      repo.storyExists.mockResolvedValue(true);
      expect(await service.list(ACCOUNT, STORY)).toEqual([]);
      expect(repo.storyExists).toHaveBeenCalledWith(ACCOUNT, STORY);
    });

    it('says no such story when the cast is empty because the story is not there', async () => {
      repo.list.mockResolvedValue([]);
      repo.storyExists.mockResolvedValue(false);
      const error = await failure(service.list(ACCOUNT, STORY));
      expect(error.code).toBe('not_found');
      expect(error.message).toBe('No such story.');
    });

    it('treats a malformed story id as no such story, without asking the database', async () => {
      for (const bad of ['7', "' OR 1=1 --", undefined, 42, STORY.slice(1)]) {
        const error = await failure(service.list(ACCOUNT, bad));
        expect(error.code, String(bad)).toBe('not_found');
        expect(error.message).toBe('No such story.');
      }
      expect(repo.list).not.toHaveBeenCalled();
    });
  });

  describe('listAll', () => {
    it('hands back everyone the account has, as the repository lists them', async () => {
      repo.listAll.mockResolvedValue([summary]);
      expect(await service.listAll(ACCOUNT)).toEqual([summary]);
      expect(repo.listAll).toHaveBeenCalledWith(ACCOUNT);
    });
  });

  describe('get', () => {
    it('returns the character', async () => {
      repo.get.mockResolvedValue(character);
      expect(await service.get(ACCOUNT, ID)).toEqual(character);
      expect(repo.get).toHaveBeenCalledWith(ACCOUNT, ID);
    });

    it('says not found when there is no such character', async () => {
      repo.get.mockResolvedValue(null);
      const error = await failure(service.get(ACCOUNT, ID));
      expect(error.code).toBe('not_found');
      expect(error.message).toBe('No such character.');
    });

    it('treats a malformed id as an address nothing lives at, without asking the database', async () => {
      for (const bad of ['7', "' OR 1=1 --", undefined, 42, ID.toUpperCase().slice(1)]) {
        const error = await failure(service.get(ACCOUNT, bad));
        expect(error.code, String(bad)).toBe('not_found');
      }
      expect(repo.get).not.toHaveBeenCalled();
    });
  });

  describe('create (under a story)', () => {
    it('validates, fills defaults, and saves under the story', async () => {
      repo.create.mockResolvedValue(character);
      expect(await service.create(ACCOUNT, STORY, { name: '  Wren ', role: 'protagonist' })).toEqual(
        character,
      );
      expect(repo.create).toHaveBeenCalledWith(ACCOUNT, STORY, {
        name: 'Wren',
        role: 'protagonist',
        ...BLANK,
      });
    });

    it('refuses bad input with the issues named, without touching the database', async () => {
      const error = await failure(service.create(ACCOUNT, STORY, { name: '', role: 'hero', extra: 1 }));
      expect(error.code).toBe('invalid');
      expect(error.message).toBe('That character cannot be saved as it is.');
      expect(error.issues.map((i) => i.path).sort()).toEqual(['', 'name', 'role']);
      expect(error.issues.find((i) => i.path === 'name')?.message).toBe('A character needs a name.');
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('refuses a story named in the body: under a story, the address says which', async () => {
      const error = await failure(service.create(ACCOUNT, STORY, { name: 'W', storyId: STORY }));
      expect(error.code).toBe('invalid');
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('says no such story for a malformed story id, before validating the body', async () => {
      const error = await failure(service.create(ACCOUNT, 'nope', { name: '' }));
      expect(error.code).toBe('not_found');
      expect(error.message).toBe('No such story.');
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('turns the repository’s story_not_found into no such story: the address names a place that is not there', async () => {
      repo.create.mockRejectedValue(
        new CharacterError('story_not_found', 'That story is not on your shelf.'),
      );
      const error = await failure(service.create(ACCOUNT, STORY, { name: 'W' }));
      expect(error.code).toBe('not_found');
      expect(error.message).toBe('No such story.');
    });

    it('lets the repository’s other errors through unchanged', async () => {
      repo.create.mockRejectedValue(new CharacterError('in_story', 'They are still part of their story.'));
      const error = await failure(service.create(ACCOUNT, STORY, { name: 'W' }));
      expect(error.code).toBe('in_story');
      repo.create.mockRejectedValue(new Error('connection refused'));
      await expect(service.create(ACCOUNT, STORY, { name: 'W' })).rejects.toThrow('connection refused');
    });
  });

  describe('createAnywhere', () => {
    it('makes a sketch when no story is named', async () => {
      const sketch = { ...character, storyId: null, storyTitle: null };
      repo.create.mockResolvedValue(sketch);
      expect(await service.createAnywhere(ACCOUNT, { name: ' Idea ', tagline: ' A line ' })).toEqual(sketch);
      expect(repo.create).toHaveBeenCalledWith(ACCOUNT, null, {
        name: 'Idea',
        role: 'supporting',
        ...BLANK,
        tagline: 'A line',
      });
    });

    it('puts the character in the story the body names', async () => {
      repo.create.mockResolvedValue(character);
      await service.createAnywhere(ACCOUNT, { name: 'Wren', storyId: STORY, role: 'protagonist' });
      expect(repo.create).toHaveBeenCalledWith(ACCOUNT, STORY, {
        name: 'Wren',
        role: 'protagonist',
        ...BLANK,
      });
    });

    it('refuses a story that is not a UUID, and a bad body, before the database', async () => {
      const error = await failure(service.createAnywhere(ACCOUNT, { name: 'W', storyId: 'nope' }));
      expect(error.code).toBe('invalid');
      expect(error.issues[0]?.path).toBe('storyId');
      expect((await failure(service.createAnywhere(ACCOUNT, { name: '' }))).code).toBe('invalid');
      expect((await failure(service.createAnywhere(ACCOUNT, null))).code).toBe('invalid');
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('lets a story that is not on the shelf through as the repository says it: a 400 on storyId', async () => {
      repo.create.mockRejectedValue(
        new CharacterError('story_not_found', 'That story is not on your shelf.', [
          { path: 'storyId', message: 'That story is not on your shelf.' },
        ]),
      );
      const error = await failure(service.createAnywhere(ACCOUNT, { name: 'W', storyId: STORY }));
      expect(error.code).toBe('story_not_found');
      expect(error.issues[0]?.path).toBe('storyId');
    });
  });

  describe('update', () => {
    it('validates the change and applies it', async () => {
      const renamed = { ...character, name: 'Wren of the Glade' };
      repo.update.mockResolvedValue(renamed);
      expect(await service.update(ACCOUNT, ID, { name: 'Wren of the Glade' })).toEqual(renamed);
      expect(repo.update).toHaveBeenCalledWith(ACCOUNT, ID, { name: 'Wren of the Glade' });
    });

    it('places a sketch in a story, or takes a character out, through the same change', async () => {
      repo.update.mockResolvedValue(character);
      await service.update(ACCOUNT, ID, { storyId: STORY });
      expect(repo.update).toHaveBeenLastCalledWith(ACCOUNT, ID, { storyId: STORY });
      await service.update(ACCOUNT, ID, { storyId: null, wants: 'Home.' });
      expect(repo.update).toHaveBeenLastCalledWith(ACCOUNT, ID, { storyId: null, wants: 'Home.' });
    });

    it('lets the repository’s refusals through: a story not on the shelf, or someone still in their story', async () => {
      repo.update.mockRejectedValue(new CharacterError('in_story', 'They are still part of their story.'));
      expect((await failure(service.update(ACCOUNT, ID, { storyId: null }))).code).toBe('in_story');
      repo.update.mockRejectedValue(
        new CharacterError('story_not_found', 'That story is not on your shelf.'),
      );
      expect((await failure(service.update(ACCOUNT, ID, { storyId: STORY }))).code).toBe('story_not_found');
    });

    it('refuses an empty or bad change before looking anything up', async () => {
      expect((await failure(service.update(ACCOUNT, ID, {}))).issues[0]?.message).toBe('Nothing to change.');
      expect((await failure(service.update(ACCOUNT, ID, { role: 'hero' }))).code).toBe('invalid');
      expect((await failure(service.update(ACCOUNT, ID, { storyId: 'nope' }))).code).toBe('invalid');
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
      expect((await failure(service.remove(ACCOUNT, '../characters'))).code).toBe('not_found');
      expect(repo.remove).toHaveBeenCalledTimes(1);
    });
  });
});

describe('charactersService (the shared instance)', () => {
  it('is built once, lazily, and needs no database to exist', () => {
    const first = charactersService();
    expect(first).toBe(charactersService());
    expect(typeof first.list).toBe('function');
    expect(typeof first.listAll).toBe('function');
  });
});
