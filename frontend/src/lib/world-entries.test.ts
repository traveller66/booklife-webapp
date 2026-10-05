import { afterEach, describe, expect, it } from 'vitest';
import { entryKinds } from '../content/site';
import { fakeApi, makeEntry, makeWorld, type FakeApi } from '../test/fake-api';
import {
  createEntry,
  deleteEntry,
  diffEntry,
  draftOfEntry,
  ENTRY_KINDS,
  getEntry,
  isEntryKind,
  listEntries,
  updateEntry,
} from './world-entries';

describe('the world-entries API functions', () => {
  let api: FakeApi;
  const world = makeWorld({ name: 'Earthsea' });

  afterEach(() => {
    api?.restore();
  });

  it('lists a world’s entries by name, without their write-ups', async () => {
    const roke = makeEntry(world.id, { name: 'Roke', body: 'Long.' });
    const gont = makeEntry(world.id, { name: 'Gont' });
    api = fakeApi({ worlds: [world], entries: [roke, gont, makeEntry('elsewhere', { name: 'Not here' })] });
    const listed = await listEntries(world.id);
    expect(listed.map((e) => e.name)).toEqual(['Gont', 'Roke']);
    expect(listed[1]).not.toHaveProperty('body');
    expect(api.calls).toEqual([{ method: 'GET', url: `/api/worlds/${world.id}/entries` }]);
  });

  it('adds an entry inside another and reads it back, write-up and all', async () => {
    const gont = makeEntry(world.id, { name: 'Gont' });
    api = fakeApi({ worlds: [world], entries: [gont] });
    const created = await createEntry(world.id, { name: 'Re Albi', kind: 'location', parentId: gont.id });
    expect(created).toMatchObject({ worldId: world.id, parentId: gont.id, name: 'Re Albi', body: '' });
    expect(api.calls[0]).toEqual({
      method: 'POST',
      url: `/api/worlds/${world.id}/entries`,
      body: { name: 'Re Albi', kind: 'location', parentId: gont.id },
    });
    expect(await getEntry(created.id)).toEqual(created);
    expect(api.calls[1]).toEqual({ method: 'GET', url: `/api/entries/${created.id}` });
  });

  it('moves, updates and deletes an entry, lifting what was inside it', async () => {
    const gont = makeEntry(world.id, { name: 'Gont' });
    const re = makeEntry(world.id, { name: 'Re Albi', parentId: gont.id });
    api = fakeApi({ worlds: [world], entries: [gont, re] });
    expect(await updateEntry(re.id, { parentId: null, summary: 'A town.' })).toMatchObject({
      parentId: null,
      summary: 'A town.',
    });
    expect(api.calls[0]).toEqual({
      method: 'PATCH',
      url: `/api/entries/${re.id}`,
      body: { parentId: null, summary: 'A town.' },
    });
    await updateEntry(re.id, { parentId: gont.id });
    await expect(deleteEntry(gont.id)).resolves.toBeUndefined();
    expect(api.entries).toEqual([expect.objectContaining({ id: re.id, parentId: null })]);
  });

  it('passes on the database’s refusal of a loop, naming the field', async () => {
    const gont = makeEntry(world.id, { name: 'Gont' });
    const re = makeEntry(world.id, { name: 'Re Albi', parentId: gont.id });
    api = fakeApi({ worlds: [world], entries: [gont, re] });
    await expect(updateEntry(gont.id, { parentId: re.id })).rejects.toMatchObject({
      kind: 'invalid',
      issues: [
        { path: 'parentId', message: 'An entry cannot sit inside itself, or inside anything it holds.' },
      ],
    });
  });

  it('escapes the ids in the address', async () => {
    api = fakeApi();
    await expect(listEntries('../worlds')).rejects.toMatchObject({ kind: 'not_found' });
    expect(api.calls[0]?.url).toBe('/api/worlds/..%2Fworlds/entries');
    await expect(getEntry('a/b')).rejects.toMatchObject({ kind: 'not_found' });
    expect(api.calls[1]?.url).toBe('/api/entries/a%2Fb');
  });
});

describe('the entry form', () => {
  const entry = { ...makeEntry('w', { name: 'Gont', summary: 'An isle.', body: 'Long.' }), parentId: null };

  it('knows the kinds, from the content', () => {
    expect(ENTRY_KINDS).toEqual(Object.keys(entryKinds));
    expect(ENTRY_KINDS).not.toContain('scene');
    expect(isEntryKind('faction')).toBe(true);
    expect(isEntryKind('scene')).toBe(false);
    expect(isEntryKind('')).toBe(false);
  });

  it('holds the top of the world as an empty choice', () => {
    expect(draftOfEntry(entry)).toEqual({
      name: 'Gont',
      kind: 'location',
      parentId: '',
      summary: 'An isle.',
      body: 'Long.',
    });
    expect(draftOfEntry({ ...entry, parentId: 'p' }).parentId).toBe('p');
  });

  it('sends only what changed, the name trimmed and the top as null', () => {
    const draft = draftOfEntry(entry);
    expect(diffEntry(entry, draft)).toEqual({});
    expect(diffEntry(entry, { ...draft, name: ' Gont ' })).toEqual({});
    expect(diffEntry(entry, { ...draft, name: 'Gont Isle', kind: 'landscape', parentId: 'p' })).toEqual({
      name: 'Gont Isle',
      kind: 'landscape',
      parentId: 'p',
    });
    expect(diffEntry({ ...entry, parentId: 'p' }, draft)).toEqual({ parentId: null });
    expect(diffEntry(entry, { ...draft, summary: '', body: 'Longer.' })).toEqual({
      summary: '',
      body: 'Longer.',
    });
  });
});
