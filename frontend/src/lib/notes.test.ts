import { afterEach, describe, expect, it } from 'vitest';
import { fakeApi, makeNote, makeStory, type FakeApi } from '../test/fake-api';
import {
  cleanTag,
  createNote,
  deleteNote,
  diffNote,
  draftOfNote,
  getNote,
  hasWords,
  listNotes,
  listTags,
  noteHeading,
  parseTags,
  storyIdFromPath,
  tagsProblem,
  tagsText,
  updateNote,
} from './notes';

const STORY = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

describe('the notes API functions', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  it('list with each filter in the query string, and only the ones given', async () => {
    api = fakeApi({ notes: [makeNote({ body: 'A dragon.', tags: ['north'] })] });
    expect((await listNotes()).notes).toHaveLength(1);
    expect(api.calls.at(-1)).toEqual({ method: 'GET', url: '/api/notes' });
    await listNotes({ q: 'dragon -harbour', tag: 'old map', storyId: STORY });
    expect(api.calls.at(-1)?.url).toBe(`/api/notes?q=dragon+-harbour&tag=old+map&storyId=${STORY}`);
    await listNotes({ q: '', tag: '' });
    expect(api.calls.at(-1)?.url).toBe('/api/notes');
  });

  it('keep hostile text inside the query string, never in the path', async () => {
    api = fakeApi();
    await listNotes({ q: '../../etc&storyId=x#', tag: '/api/account' });
    const url = api.calls.at(-1)!.url;
    expect(url.startsWith('/api/notes?')).toBe(true);
    expect(new URL(url, 'http://x').searchParams.get('q')).toBe('../../etc&storyId=x#');
    expect(new URL(url, 'http://x').searchParams.get('storyId')).toBeNull();
    await getNote('../stories').catch(() => {});
    expect(api.calls.at(-1)?.url).toBe('/api/notes/..%2Fstories');
  });

  it('create, read, change and delete a note, and read the tags', async () => {
    const story = makeStory({ title: 'Earthsea' });
    api = fakeApi({ stories: [story] });
    const note = await createNote({ body: 'A dragon.', tags: ['Dragons'], storyId: story.id });
    expect(note).toMatchObject({ body: 'A dragon.', tags: ['dragons'], storyTitle: 'Earthsea' });
    expect(api.calls.at(-1)).toMatchObject({ method: 'POST', url: '/api/notes' });
    expect(await getNote(note.id)).toEqual(note);
    expect(await updateNote(note.id, { title: 'Harbour' })).toMatchObject({ title: 'Harbour' });
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/notes/${note.id}`,
      body: { title: 'Harbour' },
    });
    expect(await listTags()).toEqual([{ tag: 'dragons', count: 1 }]);
    await deleteNote(note.id);
    expect(api.calls.at(-1)).toEqual({ method: 'DELETE', url: `/api/notes/${note.id}` });
    await expect(getNote(note.id)).rejects.toMatchObject({ kind: 'not_found' });
  });

  it('pass the server’s refusal through', async () => {
    api = fakeApi();
    await expect(createNote({ title: ' ' })).rejects.toMatchObject({
      kind: 'invalid',
      issues: [{ path: 'body', message: 'A note needs a few words.' }],
    });
    await expect(createNote({ body: 'B', storyId: STORY })).rejects.toMatchObject({
      issues: [{ path: 'storyId' }],
    });
  });
});

describe('tags', () => {
  it('clean a tag as the server keeps it', () => {
    expect(cleanTag('  Old   Map ')).toBe('old map');
    expect(cleanTag('Sea\tLore')).toBe('sea lore');
  });

  it('read a line of tags with commas between, dropping empties and repeats', () => {
    expect(parseTags('Dragons, old map , dragons,, ,North')).toEqual(['dragons', 'old map', 'north']);
    expect(parseTags('')).toEqual([]);
    expect(parseTags(' , ,')).toEqual([]);
  });

  it('write tags back as one line', () => {
    expect(tagsText(['dragons', 'old map'])).toBe('dragons, old map');
    expect(tagsText([])).toBe('');
  });

  it('say why a line of tags cannot be saved, and nothing when it can', () => {
    expect(tagsProblem('dragons, north')).toBeNull();
    expect(tagsProblem(Array.from({ length: 21 }, (_, i) => `t${i}`).join(','))).toBe(
      'A note has at most 20 tags.',
    );
    expect(tagsProblem(`${'x'.repeat(41)}, y`)).toBe('A tag is at most 40 characters.');
    // Repeats fold before counting.
    expect(tagsProblem(Array.from({ length: 25 }, () => 'same').join(','))).toBeNull();
  });
});

describe('noteHeading', () => {
  it('is the title when there is one', () => {
    expect(noteHeading({ title: '  Harbour ', body: 'A dragon.' })).toBe('Harbour');
  });

  it('is otherwise the first line with words, from the body or the excerpt', () => {
    expect(noteHeading({ title: '', body: '\n\n  A dragon sleeps.\nMore.' })).toBe('A dragon sleeps.');
    expect(noteHeading({ title: ' ', excerpt: 'From the excerpt.\nMore.' })).toBe('From the excerpt.');
    expect(noteHeading({ title: '', body: '' })).toBe('');
  });

  it('cuts a long first line at a word, near eighty characters', () => {
    const line = 'word '.repeat(30).trim();
    const heading = noteHeading({ title: '', body: line });
    expect(heading.endsWith('…')).toBe(true);
    expect(heading.length).toBeLessThanOrEqual(81);
    expect(heading.slice(0, -1).endsWith('word')).toBe(true);
    // One unbroken run of letters is cut where it must be.
    expect(noteHeading({ title: '', body: 'x'.repeat(200) })).toBe(`${'x'.repeat(80)}…`);
  });
});

describe('hasWords', () => {
  it('is true for a title or a body with more than spaces', () => {
    expect(hasWords({ title: 'T', body: '' })).toBe(true);
    expect(hasWords({ title: '', body: 'B' })).toBe(true);
    expect(hasWords({ title: ' ', body: '\n\t' })).toBe(false);
  });
});

describe('the edit form', () => {
  const note = makeNote({
    title: 'T',
    body: 'B',
    source: 'S',
    tags: ['a', 'b'],
    storyId: STORY,
    storyTitle: 'X',
  });

  it('starts from the note, with the tags as one line and no story as empty', () => {
    expect(draftOfNote(note)).toEqual({ title: 'T', body: 'B', source: 'S', tags: 'a, b', storyId: STORY });
    expect(draftOfNote(makeNote({ storyId: null })).storyId).toBe('');
  });

  it('sends only what changed', () => {
    const draft = draftOfNote(note);
    expect(diffNote(note, draft)).toEqual({});
    expect(diffNote(note, { ...draft, tags: 'A,  b' })).toEqual({});
    expect(diffNote(note, { ...draft, title: 'T2', tags: 'b, a' })).toEqual({
      title: 'T2',
      tags: ['b', 'a'],
    });
    expect(diffNote(note, { ...draft, body: '', source: '' })).toEqual({ body: '', source: '' });
    expect(diffNote(note, { ...draft, storyId: '' })).toEqual({ storyId: null });
    expect(
      diffNote(makeNote({ storyId: null }), { ...draftOfNote(makeNote({ storyId: null })), storyId: STORY }),
    ).toMatchObject({
      storyId: STORY,
    });
  });
});

describe('storyIdFromPath', () => {
  it('finds the story an address belongs to, at any depth', () => {
    expect(storyIdFromPath(`/stories/${STORY}`)).toBe(STORY);
    expect(storyIdFromPath(`/stories/${STORY}/write/5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f`)).toBe(STORY);
    expect(storyIdFromPath(`/stories/${STORY}/characters/x`)).toBe(STORY);
  });

  it('finds none elsewhere, or where the id is not one', () => {
    for (const path of [
      '/',
      '/stories',
      '/notebook',
      `/worlds/${STORY}`,
      '/stories/not-an-id',
      `/stories/${STORY}x`,
    ]) {
      expect(storyIdFromPath(path), path).toBeNull();
    }
  });
});
