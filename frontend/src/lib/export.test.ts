import { afterEach, describe, expect, it } from 'vitest';
import { fakeApi, makeCharacter, makeStory, type FakeApi } from '../test/fake-api';
import { ApiError } from './api';
import { choiceFromSearch, EXPORT_TARGETS, getExport, isExportTarget, namesOne } from './export';

describe('getExport', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  it('asks for the target, and the id when there is one, and returns the bundle', async () => {
    const story = makeStory({ title: 'Mist' });
    const mara = makeCharacter(story.id, { name: 'Mara' });
    api = fakeApi({ stories: [story], characters: [mara] });
    const bundle = await getExport({ target: 'story', id: story.id });
    expect(api.calls).toEqual([{ method: 'GET', url: `/api/export?target=story&id=${story.id}` }]);
    expect(bundle.target).toBe('story');
    expect(bundle.stories.map((s) => s.story.id)).toEqual([story.id]);
    expect(bundle.stories[0]!.characters.map((c) => c.name)).toEqual(['Mara']);
    const everything = await getExport({ target: 'everything' });
    expect(api.calls[1]).toEqual({ method: 'GET', url: '/api/export?target=everything' });
    expect(everything.goals).not.toBeNull();
  });

  it('keeps a hostile id inside the query string, never as a path', async () => {
    api = fakeApi([]);
    await expect(getExport({ target: 'character', id: '../../etc/passwd?x=1&y=2' })).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(api.calls[0]!.url).toBe('/api/export?target=character&id=..%2F..%2Fetc%2Fpasswd%3Fx%3D1%26y%3D2');
  });

  it('says why when the server refuses', async () => {
    api = fakeApi([]);
    const error = await getExport({ target: 'story', id: 'gone' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).kind).toBe('not_found');
  });
});

describe('the targets', () => {
  it('are five, and two of them name one thing', () => {
    expect(EXPORT_TARGETS).toEqual(['story', 'stories', 'character', 'characters', 'everything']);
    expect(EXPORT_TARGETS.filter(namesOne)).toEqual(['story', 'character']);
    for (const target of EXPORT_TARGETS) expect(isExportTarget(target)).toBe(true);
    for (const bad of ['', 'all', 'Story', 'stories ', "' OR 1=1"]) expect(isExportTarget(bad)).toBe(false);
  });
});

describe('choiceFromSearch', () => {
  it('reads the story or the character a link chose', () => {
    expect(choiceFromSearch('?story=abc')).toEqual({ target: 'story', id: 'abc' });
    expect(choiceFromSearch('?character=def&x=1')).toEqual({ target: 'character', id: 'def' });
    expect(choiceFromSearch('?story=abc&character=def')).toEqual({ target: 'story', id: 'abc' });
    expect(choiceFromSearch('?story=a%20b')).toEqual({ target: 'story', id: 'a b' });
  });

  it('is null for an address that names neither, or names one emptily', () => {
    for (const search of ['', '?', '?x=1', '?story=', '?character='])
      expect(choiceFromSearch(search)).toBeNull();
  });
});
