import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RelationshipError } from './relationships.errors';
import type { Relationship, RelationshipsRepository } from './relationships.repository';
import { createRelationshipsService, relationshipsService } from './relationships.service';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const A = '1a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const B = '2b4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

const relationship: Relationship = {
  id: ID,
  storyId: STORY,
  characterA: { id: A, name: 'Ash' },
  characterB: { id: B, name: 'Wren' },
  kind: 'rival',
  note: '',
  createdAt: '2026-10-04T18:00:00.000Z',
  updatedAt: '2026-10-04T18:00:00.000Z',
};

function fakeRepository() {
  return {
    list: vi.fn<RelationshipsRepository['list']>(),
    storyExists: vi.fn<RelationshipsRepository['storyExists']>(),
    get: vi.fn<RelationshipsRepository['get']>(),
    create: vi.fn<RelationshipsRepository['create']>(),
    update: vi.fn<RelationshipsRepository['update']>(),
    remove: vi.fn<RelationshipsRepository['remove']>(),
  };
}

async function failure(promise: Promise<unknown>): Promise<RelationshipError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(RelationshipError);
    return error as RelationshipError;
  }
  throw new Error('expected the call to fail');
}

describe('relationships service', () => {
  let repo: ReturnType<typeof fakeRepository>;
  let service: ReturnType<typeof createRelationshipsService>;

  beforeEach(() => {
    repo = fakeRepository();
    service = createRelationshipsService(repo);
  });

  describe('list', () => {
    it('lists a story’s relationships without asking whether the story exists', async () => {
      repo.list.mockResolvedValue([relationship]);
      expect(await service.list(ACCOUNT, STORY)).toEqual([relationship]);
      expect(repo.storyExists).not.toHaveBeenCalled();
    });

    it('returns an empty list for a story with no ties yet, and no such story otherwise', async () => {
      repo.list.mockResolvedValue([]);
      repo.storyExists.mockResolvedValue(true);
      expect(await service.list(ACCOUNT, STORY)).toEqual([]);
      repo.storyExists.mockResolvedValue(false);
      expect((await failure(service.list(ACCOUNT, STORY))).message).toBe('No such story.');
    });

    it('treats a malformed story id as no such story, without asking the database', async () => {
      for (const bad of ['7', "' OR 1=1 --", undefined, 42]) {
        expect((await failure(service.list(ACCOUNT, bad))).code, String(bad)).toBe('not_found');
      }
      expect(repo.list).not.toHaveBeenCalled();
    });
  });

  describe('get', () => {
    it('returns the relationship, or not found', async () => {
      repo.get.mockResolvedValue(relationship);
      expect(await service.get(ACCOUNT, ID)).toEqual(relationship);
      repo.get.mockResolvedValue(null);
      expect((await failure(service.get(ACCOUNT, ID))).message).toBe('No such relationship.');
      expect((await failure(service.get(ACCOUNT, 'nope'))).code).toBe('not_found');
      expect(repo.get).toHaveBeenCalledTimes(2);
    });
  });

  describe('create', () => {
    it('validates, fills defaults, and sorts the pair into canonical order', async () => {
      repo.create.mockResolvedValue(relationship);
      expect(await service.create(ACCOUNT, STORY, { characterA: B, characterB: A })).toEqual(relationship);
      expect(repo.create).toHaveBeenCalledWith(ACCOUNT, STORY, {
        characterA: A,
        characterB: B,
        kind: 'other',
        note: '',
      });
    });

    it('keeps an already ordered pair as it is, with its kind and note', async () => {
      repo.create.mockResolvedValue(relationship);
      await service.create(ACCOUNT, STORY, { characterA: A, characterB: B, kind: 'rival', note: 'n' });
      expect(repo.create).toHaveBeenCalledWith(ACCOUNT, STORY, {
        characterA: A,
        characterB: B,
        kind: 'rival',
        note: 'n',
      });
    });

    it('refuses bad input with the issues named, without touching the database', async () => {
      const error = await failure(
        service.create(ACCOUNT, STORY, { characterA: A, characterB: B, kind: 'x' }),
      );
      expect(error.code).toBe('invalid');
      expect(error.message).toBe('That relationship cannot be saved as it is.');
      expect(error.issues.map((i) => i.path)).toEqual(['kind']);
      // The self-pair rule is a refinement: zod reaches it once the fields themselves are sound.
      const self = await failure(service.create(ACCOUNT, STORY, { characterA: A, characterB: A }));
      expect(self.issues).toEqual([
        { path: 'characterB', message: 'A character cannot be related to themselves.' },
      ]);
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('says no such story for a malformed story id, before validating the body', async () => {
      expect((await failure(service.create(ACCOUNT, 'nope', {}))).message).toBe('No such story.');
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('lets the repository’s own errors through unchanged', async () => {
      repo.create.mockRejectedValue(new RelationshipError('already_linked', 'Those two are already linked.'));
      expect((await failure(service.create(ACCOUNT, STORY, { characterA: A, characterB: B }))).code).toBe(
        'already_linked',
      );
      repo.create.mockRejectedValue(new Error('connection refused'));
      await expect(service.create(ACCOUNT, STORY, { characterA: A, characterB: B })).rejects.toThrow(
        'connection refused',
      );
    });
  });

  describe('update', () => {
    it('validates the change and applies it', async () => {
      const kinder = { ...relationship, kind: 'friend' as const };
      repo.update.mockResolvedValue(kinder);
      expect(await service.update(ACCOUNT, ID, { kind: 'friend' })).toEqual(kinder);
      expect(repo.update).toHaveBeenCalledWith(ACCOUNT, ID, { kind: 'friend' });
    });

    it('refuses an empty, bad or pair-changing change before looking anything up', async () => {
      expect((await failure(service.update(ACCOUNT, ID, {}))).issues[0]?.message).toBe('Nothing to change.');
      expect((await failure(service.update(ACCOUNT, ID, { characterA: B }))).code).toBe('invalid');
      expect((await failure(service.update(ACCOUNT, ID, null))).code).toBe('invalid');
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('says not found for a missing or malformed id', async () => {
      repo.update.mockResolvedValue(null);
      expect((await failure(service.update(ACCOUNT, ID, { note: 'n' }))).code).toBe('not_found');
      expect((await failure(service.update(ACCOUNT, 'nope', { note: 'n' }))).code).toBe('not_found');
      expect(repo.update).toHaveBeenCalledTimes(1);
    });
  });

  describe('remove', () => {
    it('deletes, or says not found', async () => {
      repo.remove.mockResolvedValue(true);
      await expect(service.remove(ACCOUNT, ID)).resolves.toBeUndefined();
      repo.remove.mockResolvedValue(false);
      expect((await failure(service.remove(ACCOUNT, ID))).code).toBe('not_found');
      expect((await failure(service.remove(ACCOUNT, '../x'))).code).toBe('not_found');
      expect(repo.remove).toHaveBeenCalledTimes(2);
    });
  });
});

describe('relationshipsService (the shared instance)', () => {
  it('is built once, lazily, and needs no database to exist', () => {
    const first = relationshipsService();
    expect(first).toBe(relationshipsService());
    expect(typeof first.list).toBe('function');
  });
});
