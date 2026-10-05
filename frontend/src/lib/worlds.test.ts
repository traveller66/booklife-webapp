import { afterEach, describe, expect, it } from 'vitest';
import { fakeApi, makeEntry, makeStory, makeWorld, type FakeApi } from '../test/fake-api';
import { ApiError } from './api';
import {
  createWorld,
  deleteWorld,
  describeEntries,
  describeStoriesSetHere,
  diffWorld,
  draftOfWorld,
  getWorld,
  listWorlds,
  updateWorld,
} from './worlds';

describe('the worlds API functions', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  it('lists the worlds with what is in them and the stories set there', async () => {
    const world = makeWorld({ name: 'Earthsea' });
    api = fakeApi({
      worlds: [world],
      entries: [makeEntry(world.id), makeEntry(world.id)],
      stories: [makeStory({ worldId: world.id }), makeStory()],
    });
    expect(await listWorlds()).toEqual([{ ...world, entryCount: 2, storyCount: 1 }]);
    expect(api.calls).toEqual([{ method: 'GET', url: '/api/worlds' }]);
  });

  it('creates a world and reads it back with its stories', async () => {
    api = fakeApi();
    const created = await createWorld({ name: 'Earthsea' });
    expect(created).toMatchObject({ name: 'Earthsea', description: '', rules: '' });
    expect(api.calls[0]).toEqual({ method: 'POST', url: '/api/worlds', body: { name: 'Earthsea' } });
    const story = makeStory({ title: 'A Wizard', worldId: created.id });
    api.stories.push(story);
    expect(await getWorld(created.id)).toEqual({
      world: { ...created, storyCount: 1 },
      stories: [{ id: story.id, title: 'A Wizard', status: 'idea', archived: false }],
    });
  });

  it('updates and deletes a world; its stories stay, with no world', async () => {
    const world = makeWorld({ name: 'Earthsea' });
    const story = makeStory({ worldId: world.id });
    api = fakeApi({ worlds: [world], stories: [story], entries: [makeEntry(world.id)] });
    expect(await updateWorld(world.id, { rules: 'Names.' })).toMatchObject({ rules: 'Names.' });
    expect(api.calls[0]).toEqual({
      method: 'PATCH',
      url: `/api/worlds/${world.id}`,
      body: { rules: 'Names.' },
    });
    await expect(deleteWorld(world.id)).resolves.toBeUndefined();
    expect(api.worlds).toEqual([]);
    expect(api.entries).toEqual([]);
    expect(api.stories[0]?.worldId).toBeNull();
  });

  it('escapes the id in the address, so a path trick stays a (missing) id', async () => {
    api = fakeApi();
    await expect(getWorld('../stories')).rejects.toMatchObject({ kind: 'not_found' });
    expect(api.calls[0]?.url).toBe('/api/worlds/..%2Fstories');
  });

  it('passes the server’s refusal on as an ApiError with its issues', async () => {
    api = fakeApi();
    const error = await createWorld({ name: '  ' }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      kind: 'invalid',
      issues: [{ path: 'name', message: 'A world needs a name.' }],
    });
  });
});

describe('the world form', () => {
  const world = makeWorld({ name: 'Earthsea', description: 'Islands.', rules: 'Names.' });

  it('starts from the world as loaded', () => {
    expect(draftOfWorld(world)).toEqual({ name: 'Earthsea', description: 'Islands.', rules: 'Names.' });
  });

  it('sends only what changed, with the name trimmed', () => {
    expect(diffWorld(world, draftOfWorld(world))).toEqual({});
    expect(diffWorld(world, { ...draftOfWorld(world), name: ' Earthsea ' })).toEqual({});
    expect(diffWorld(world, { name: 'The Archipelago ', description: 'Islands.', rules: '' })).toEqual({
      name: 'The Archipelago',
      rules: '',
    });
    expect(diffWorld(world, { ...draftOfWorld(world), description: 'Many islands.' })).toEqual({
      description: 'Many islands.',
    });
  });
});

describe('the counts', () => {
  it('words entries and stories like the chapters on the shelf', () => {
    expect(describeEntries(0)).toBe('no entries yet');
    expect(describeEntries(1)).toBe('1 entry');
    expect(describeEntries(1200)).toBe('1,200 entries');
    expect(describeStoriesSetHere(0)).toBe('no stories yet');
    expect(describeStoriesSetHere(1)).toBe('1 story');
    expect(describeStoriesSetHere(3)).toBe('3 stories');
  });
});
