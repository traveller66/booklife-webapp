import { afterEach, describe, expect, it } from 'vitest';
import { characterRoles } from '../content/site';
import { fakeApi, makeCharacter, makeStory, type FakeApi } from '../test/fake-api';
import { ApiError } from './api';
import {
  CHARACTER_ROLES,
  createCharacter,
  deleteCharacter,
  diffCharacter,
  draftOf,
  getCharacter,
  isCharacterRole,
  listCharacters,
  updateCharacter,
} from './characters';

describe('the characters API functions', () => {
  let api: FakeApi;
  const story = makeStory({ title: 'Mist' });

  afterEach(() => {
    api?.restore();
  });

  it('lists the cast of a story, by name', async () => {
    const b = makeCharacter(story.id, { name: 'Bramble' });
    const a = makeCharacter(story.id, { name: 'Ash' });
    api = fakeApi([story], [b, a, makeCharacter('elsewhere', { name: 'Not here' })]);
    expect(await listCharacters(story.id)).toEqual([a, b]);
    expect(api.calls).toEqual([{ method: 'GET', url: `/api/stories/${story.id}/characters` }]);
  });

  it('adds a character to a story and reads one back', async () => {
    api = fakeApi([story]);
    const created = await createCharacter(story.id, { name: 'Wren', role: 'protagonist' });
    expect(created).toMatchObject({ storyId: story.id, name: 'Wren', role: 'protagonist' });
    expect(api.calls[0]).toEqual({
      method: 'POST',
      url: `/api/stories/${story.id}/characters`,
      body: { name: 'Wren', role: 'protagonist' },
    });
    expect(await getCharacter(created.id)).toEqual(created);
    expect(api.calls[1]).toEqual({ method: 'GET', url: `/api/characters/${created.id}` });
  });

  it('updates and deletes one character', async () => {
    const wren = makeCharacter(story.id, { name: 'Wren' });
    api = fakeApi([story], [wren]);
    const renamed = await updateCharacter(wren.id, { name: 'Wren of the Glade', arc: 'Up.' });
    expect(renamed).toMatchObject({ name: 'Wren of the Glade', arc: 'Up.' });
    expect(api.calls[0]).toEqual({
      method: 'PATCH',
      url: `/api/characters/${wren.id}`,
      body: { name: 'Wren of the Glade', arc: 'Up.' },
    });
    await expect(deleteCharacter(wren.id)).resolves.toBeUndefined();
    expect(api.characters).toEqual([]);
  });

  it('escapes the id in the address, so a path trick stays a (missing) id', async () => {
    api = fakeApi([story]);
    await expect(getCharacter('../stories')).rejects.toBeInstanceOf(ApiError);
    expect(api.calls[0]?.url).toBe('/api/characters/..%2Fstories');
    await expect(listCharacters('a/b')).rejects.toBeInstanceOf(ApiError);
    expect(api.calls[1]?.url).toBe('/api/stories/a%2Fb/characters');
  });

  it('passes the server’s refusals through as ApiErrors', async () => {
    api = fakeApi([story]);
    const error = await createCharacter(story.id, { name: '  ' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).kind).toBe('invalid');
    expect((error as ApiError).issues).toEqual([{ path: 'name', message: 'A character needs a name.' }]);
    const missing = await getCharacter('00000000-0000-4000-8000-999999999999').catch((e: unknown) => e);
    expect((missing as ApiError).kind).toBe('not_found');
  });
});

describe('roles', () => {
  it('come from the site’s words, keys matching the API', () => {
    expect(CHARACTER_ROLES).toEqual(Object.keys(characterRoles));
    expect(CHARACTER_ROLES).toEqual(['protagonist', 'antagonist', 'supporting', 'minor']);
    for (const role of CHARACTER_ROLES) expect(isCharacterRole(role)).toBe(true);
    expect(isCharacterRole('hero')).toBe(false);
    expect(isCharacterRole('Protagonist')).toBe(false);
    expect(isCharacterRole('')).toBe(false);
  });
});

describe('draftOf and diffCharacter', () => {
  const character = makeCharacter('story', {
    name: 'Wren',
    role: 'supporting',
    traits: 'Quick.',
    backstory: 'Born in the mist.',
    arc: '',
    notes: '',
  });

  it('turns a character into just its editable fields', () => {
    expect(draftOf(character)).toEqual({
      name: 'Wren',
      role: 'supporting',
      traits: 'Quick.',
      backstory: 'Born in the mist.',
      arc: '',
      notes: '',
    });
  });

  it('sends nothing when nothing changed', () => {
    expect(diffCharacter(character, draftOf(character))).toEqual({});
  });

  it('sends only the fields that changed, with the name trimmed', () => {
    expect(diffCharacter(character, { ...draftOf(character), name: '  Wren  ' })).toEqual({});
    expect(diffCharacter(character, { ...draftOf(character), name: ' Wren of the Glade ' })).toEqual({
      name: 'Wren of the Glade',
    });
    expect(
      diffCharacter(character, {
        name: 'Wren',
        role: 'protagonist',
        traits: 'Quick.',
        backstory: '',
        arc: 'Up.',
        notes: 'Voice: dry.',
      }),
    ).toEqual({ role: 'protagonist', backstory: '', arc: 'Up.', notes: 'Voice: dry.' });
  });

  it('reports an emptied name as an empty string, for the page to refuse locally', () => {
    expect(diffCharacter(character, { ...draftOf(character), name: '   ' })).toEqual({ name: '' });
  });
});
