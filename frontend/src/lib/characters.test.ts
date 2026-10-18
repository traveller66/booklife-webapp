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
  groupByStory,
  isCharacterRole,
  isSketch,
  listAllCharacters,
  listCharacters,
  SKETCH_PROMPTS,
  startCharacter,
  updateCharacter,
  type CharacterSummary,
} from './characters';

describe('the characters API functions', () => {
  let api: FakeApi;
  const story = makeStory({ title: 'Mist' });

  afterEach(() => {
    api?.restore();
  });

  it('lists the cast of a story, by name, each with the story’s title', async () => {
    const b = makeCharacter(story.id, { name: 'Bramble' });
    const a = makeCharacter(story.id, { name: 'Ash' });
    api = fakeApi([story], [b, a, makeCharacter('elsewhere', { name: 'Not here' }), makeCharacter(null)]);
    expect(await listCharacters(story.id)).toEqual([
      { ...a, storyTitle: 'Mist' },
      { ...b, storyTitle: 'Mist' },
    ]);
    expect(api.calls).toEqual([{ method: 'GET', url: `/api/stories/${story.id}/characters` }]);
  });

  it('lists everyone, sketches included, as summaries', async () => {
    const wren = makeCharacter(story.id, { name: 'Wren', role: 'protagonist' });
    const idea = makeCharacter(null, { name: 'An idea', tagline: 'A line.' });
    api = fakeApi([story], [wren, idea]);
    const everyone = await listAllCharacters();
    expect(everyone).toEqual([
      {
        id: idea.id,
        storyId: null,
        storyTitle: null,
        storyArchived: false,
        name: 'An idea',
        role: 'supporting',
        tagline: 'A line.',
        createdAt: idea.createdAt,
        updatedAt: idea.updatedAt,
      },
      {
        id: wren.id,
        storyId: story.id,
        storyTitle: 'Mist',
        storyArchived: false,
        name: 'Wren',
        role: 'protagonist',
        tagline: '',
        createdAt: wren.createdAt,
        updatedAt: wren.updatedAt,
      },
    ]);
    expect(api.calls).toEqual([{ method: 'GET', url: '/api/characters' }]);
  });

  it('adds a character to a story and reads one back', async () => {
    api = fakeApi([story]);
    const created = await createCharacter(story.id, { name: 'Wren', role: 'protagonist' });
    expect(created).toMatchObject({
      storyId: story.id,
      storyTitle: 'Mist',
      name: 'Wren',
      role: 'protagonist',
    });
    expect(api.calls[0]).toEqual({
      method: 'POST',
      url: `/api/stories/${story.id}/characters`,
      body: { name: 'Wren', role: 'protagonist' },
    });
    expect(await getCharacter(created.id)).toEqual(created);
    expect(api.calls[1]).toEqual({ method: 'GET', url: `/api/characters/${created.id}` });
  });

  it('starts a sketch outside any story, or someone in the story named', async () => {
    api = fakeApi([story]);
    const sketch = await startCharacter({ name: 'Someone', tagline: 'A keeper of gulls.' });
    expect(sketch).toMatchObject({
      storyId: null,
      storyTitle: null,
      name: 'Someone',
      tagline: 'A keeper of gulls.',
    });
    expect(isSketch(sketch)).toBe(true);
    expect(api.calls[0]).toEqual({
      method: 'POST',
      url: '/api/characters',
      body: { name: 'Someone', tagline: 'A keeper of gulls.' },
    });
    const placed = await startCharacter({ name: 'Wren', storyId: story.id });
    expect(placed).toMatchObject({ storyId: story.id, storyTitle: 'Mist' });
    expect(isSketch(placed)).toBe(false);
  });

  it('updates and deletes one character, the story link included', async () => {
    const wren = makeCharacter(story.id, { name: 'Wren' });
    api = fakeApi([story], [wren]);
    const renamed = await updateCharacter(wren.id, { name: 'Wren of the Glade', arc: 'Up.', voice: 'Dry.' });
    expect(renamed).toMatchObject({ name: 'Wren of the Glade', arc: 'Up.', voice: 'Dry.' });
    expect(api.calls[0]).toEqual({
      method: 'PATCH',
      url: `/api/characters/${wren.id}`,
      body: { name: 'Wren of the Glade', arc: 'Up.', voice: 'Dry.' },
    });
    const out = await updateCharacter(wren.id, { storyId: null });
    expect(out).toMatchObject({ storyId: null, storyTitle: null });
    expect(api.calls[1]).toEqual({
      method: 'PATCH',
      url: `/api/characters/${wren.id}`,
      body: { storyId: null },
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
    const noShelf = await startCharacter({
      name: 'W',
      storyId: '00000000-0000-4000-8000-999999999999',
    }).catch((e: unknown) => e);
    expect((noShelf as ApiError).issues).toEqual([
      { path: 'storyId', message: 'That story is not on your shelf.' },
    ]);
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
    tagline: 'A pixie.',
    fears: 'Heights.',
  });

  it('turns a character into just its editable fields, the story as its id or empty', () => {
    expect(draftOf(character)).toEqual({
      name: 'Wren',
      role: 'supporting',
      storyId: 'story',
      traits: 'Quick.',
      backstory: 'Born in the mist.',
      arc: '',
      notes: '',
      tagline: 'A pixie.',
      appearance: '',
      voice: '',
      wants: '',
      fears: 'Heights.',
      wound: '',
      secret: '',
    });
    expect(draftOf(makeCharacter(null)).storyId).toBe('');
  });

  it('sends nothing when nothing changed', () => {
    expect(diffCharacter(character, draftOf(character))).toEqual({});
  });

  it('sends only the fields that changed, with the name and the line trimmed', () => {
    expect(
      diffCharacter(character, { ...draftOf(character), name: '  Wren  ', tagline: ' A pixie. ' }),
    ).toEqual({});
    expect(diffCharacter(character, { ...draftOf(character), name: ' Wren of the Glade ' })).toEqual({
      name: 'Wren of the Glade',
    });
    expect(
      diffCharacter(character, {
        ...draftOf(character),
        role: 'protagonist',
        backstory: '',
        arc: 'Up.',
        notes: 'Dry.',
        voice: 'Clipped, never a wasted word.',
        fears: '',
      }),
    ).toEqual({
      role: 'protagonist',
      backstory: '',
      arc: 'Up.',
      notes: 'Dry.',
      voice: 'Clipped, never a wasted word.',
      fears: '',
    });
  });

  it('sends the story as null when emptied, and as the id when chosen', () => {
    expect(diffCharacter(character, { ...draftOf(character), storyId: '' })).toEqual({ storyId: null });
    expect(diffCharacter(character, { ...draftOf(character), storyId: 'other' })).toEqual({
      storyId: 'other',
    });
    const sketch = makeCharacter(null);
    expect(diffCharacter(sketch, { ...draftOf(sketch), storyId: 'story' })).toEqual({ storyId: 'story' });
    expect(diffCharacter(sketch, draftOf(sketch))).toEqual({});
  });

  it('reports an emptied name as an empty string, for the page to refuse locally', () => {
    expect(diffCharacter(character, { ...draftOf(character), name: '   ' })).toEqual({ name: '' });
  });

  it('knows the six prompts, in the order the profile shows them', () => {
    expect(SKETCH_PROMPTS).toEqual(['appearance', 'voice', 'wants', 'fears', 'wound', 'secret']);
  });
});

describe('groupByStory', () => {
  const summary = (overrides: Partial<CharacterSummary>): CharacterSummary => ({
    id: overrides.name ?? 'x',
    storyId: null,
    storyTitle: null,
    storyArchived: false,
    name: 'x',
    role: 'supporting',
    tagline: '',
    createdAt: '2026-10-18T09:00:00.000Z',
    updatedAt: '2026-10-18T09:00:00.000Z',
    ...overrides,
  });

  it('puts the sketches first by name, then each story’s cast by title, the put-away stories last', () => {
    const grouped = groupByStory([
      summary({ name: 'Zed', storyId: 's2', storyTitle: 'Beta' }),
      summary({ name: 'Moss', storyId: 's3', storyTitle: 'Alpha, Put Away', storyArchived: true }),
      summary({ name: 'An idea' }),
      summary({ name: 'Ash', storyId: 's1', storyTitle: 'Gamma' }),
      summary({ name: 'Wren', storyId: 's2', storyTitle: 'Beta' }),
      summary({ name: 'Another idea' }),
    ]);
    expect(grouped.sketches.map((c) => c.name)).toEqual(['An idea', 'Another idea']);
    expect(grouped.stories.map((s) => [s.title, s.archived, s.characters.map((c) => c.name)])).toEqual([
      ['Beta', false, ['Wren', 'Zed']],
      ['Gamma', false, ['Ash']],
      ['Alpha, Put Away', true, ['Moss']],
    ]);
  });

  it('is empty on both sides when there is no one', () => {
    expect(groupByStory([])).toEqual({ sketches: [], stories: [] });
  });
});
