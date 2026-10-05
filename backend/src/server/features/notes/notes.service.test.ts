import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NoteError } from './notes.errors';
import type { Note, NotesRepository } from './notes.repository';
import { createNotesService, notesService } from './notes.service';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const NOTE = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const note: Note = {
  id: NOTE,
  storyId: null,
  storyTitle: null,
  title: 'Harbour',
  body: 'A dragon sleeps.',
  source: '',
  tags: ['dragons'],
  createdAt: '2026-10-05T09:00:00.000Z',
  updatedAt: '2026-10-05T09:00:00.000Z',
};

function fakeRepository() {
  return {
    list: vi.fn<NotesRepository['list']>().mockResolvedValue({ notes: [], more: false }),
    get: vi.fn<NotesRepository['get']>(),
    create: vi.fn<NotesRepository['create']>(),
    update: vi.fn<NotesRepository['update']>(),
    remove: vi.fn<NotesRepository['remove']>(),
    tags: vi.fn<NotesRepository['tags']>(),
  };
}

async function failure(promise: Promise<unknown>): Promise<NoteError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(NoteError);
    return error as NoteError;
  }
  throw new Error('expected the call to fail');
}

describe('notes service', () => {
  let repo: ReturnType<typeof fakeRepository>;
  let service: ReturnType<typeof createNotesService>;

  beforeEach(() => {
    repo = fakeRepository();
    service = createNotesService(repo);
  });

  it('lists with the filters given, cleaned, and leaves out the empty ones', async () => {
    await service.list(ACCOUNT, {});
    expect(repo.list).toHaveBeenLastCalledWith(ACCOUNT, {});
    await service.list(ACCOUNT, { q: '  dragon ', tag: ' North ', storyId: STORY });
    expect(repo.list).toHaveBeenLastCalledWith(ACCOUNT, { q: 'dragon', tag: 'north', storyId: STORY });
    await service.list(ACCOUNT, { q: '   ', tag: '  ' });
    expect(repo.list).toHaveBeenLastCalledWith(ACCOUNT, {});
  });

  it('refuses a malformed filter before asking the database', async () => {
    const bad = await failure(service.list(ACCOUNT, { storyId: "' OR 1=1 --" }));
    expect(bad.code).toBe('invalid');
    expect(bad.message).toBe('That search cannot be made as it is.');
    expect(bad.issues[0]?.path).toBe('storyId');
    expect((await failure(service.list(ACCOUNT, { limit: '9999' }))).code).toBe('invalid');
    expect((await failure(service.list(ACCOUNT, { q: 'x'.repeat(201) }))).code).toBe('invalid');
    expect(repo.list).not.toHaveBeenCalled();
  });

  it('reads a note, and treats a missing or malformed id as nothing there', async () => {
    repo.get.mockResolvedValueOnce(note);
    expect(await service.get(ACCOUNT, NOTE)).toEqual(note);
    expect(repo.get).toHaveBeenCalledWith(ACCOUNT, NOTE);
    repo.get.mockResolvedValueOnce(null);
    expect((await failure(service.get(ACCOUNT, NOTE))).code).toBe('not_found');
    for (const id of ['tags', '../x', "1' OR '1'='1", undefined]) {
      expect((await failure(service.get(ACCOUNT, id))).code).toBe('not_found');
    }
    expect(repo.get).toHaveBeenCalledTimes(2);
  });

  it('creates a note from what was sent, cleaned and filled in', async () => {
    repo.create.mockResolvedValue(note);
    expect(await service.create(ACCOUNT, { body: 'A dragon sleeps.', tags: [' Dragons '] })).toEqual(note);
    expect(repo.create).toHaveBeenCalledWith(ACCOUNT, {
      title: '',
      body: 'A dragon sleeps.',
      source: '',
      tags: ['dragons'],
      storyId: null,
    });
  });

  it('refuses a note with nothing in it, naming the body, without touching the database', async () => {
    const empty = await failure(service.create(ACCOUNT, { title: ' ' }));
    expect(empty.code).toBe('invalid');
    expect(empty.message).toBe('That note cannot be saved as it is.');
    expect(empty.issues).toEqual([{ path: 'body', message: 'A note needs a few words.' }]);
    expect((await failure(service.create(ACCOUNT, 'just text'))).code).toBe('invalid');
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('changes a note, and says when there is none', async () => {
    repo.update.mockResolvedValueOnce({ ...note, title: 'New' });
    expect(await service.update(ACCOUNT, NOTE, { title: 'New' })).toMatchObject({ title: 'New' });
    expect(repo.update).toHaveBeenCalledWith(ACCOUNT, NOTE, { title: 'New' });
    repo.update.mockResolvedValueOnce(null);
    expect((await failure(service.update(ACCOUNT, NOTE, { title: 'New' }))).code).toBe('not_found');
    const nothing = await failure(service.update(ACCOUNT, NOTE, {}));
    expect(nothing.code).toBe('invalid');
    expect(nothing.message).toBe('That change cannot be saved as it is.');
    expect((await failure(service.update(ACCOUNT, 'nope', { title: 'New' }))).code).toBe('not_found');
  });

  it('passes on the repository’s own refusals', async () => {
    const refusal = new NoteError('story_not_found', 'That story is not on your shelf.');
    repo.create.mockRejectedValue(refusal);
    await expect(service.create(ACCOUNT, { body: 'B', storyId: STORY })).rejects.toBe(refusal);
  });

  it('deletes a note, and says when there was none', async () => {
    repo.remove.mockResolvedValueOnce(true);
    await service.remove(ACCOUNT, NOTE);
    expect(repo.remove).toHaveBeenCalledWith(ACCOUNT, NOTE);
    repo.remove.mockResolvedValueOnce(false);
    expect((await failure(service.remove(ACCOUNT, NOTE))).code).toBe('not_found');
    expect((await failure(service.remove(ACCOUNT, 'nope'))).code).toBe('not_found');
  });

  it('passes the tags through', async () => {
    repo.tags.mockResolvedValue([{ tag: 'dragons', count: 2 }]);
    expect(await service.tags(ACCOUNT)).toEqual([{ tag: 'dragons', count: 2 }]);
    expect(repo.tags).toHaveBeenCalledWith(ACCOUNT);
  });

  it('builds the default service once, on first use', () => {
    const first = notesService();
    expect(notesService()).toBe(first);
    expect(typeof first.list).toBe('function');
  });
});
