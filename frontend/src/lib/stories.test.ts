import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storyKinds, storyStatuses } from '../content/site';
import {
  createStory,
  deleteStory,
  diffStory,
  draftOf,
  parseTargetWords,
  getStory,
  isStoryKind,
  isStoryStatus,
  listStories,
  STORY_KINDS,
  STORY_STATUSES,
  updateStory,
  type Story,
} from './stories';

const story: Story = {
  id: '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f',
  worldId: null,
  title: 'Mist',
  kind: 'novel',
  status: 'idea',
  synopsis: 'Original.',
  targetWords: null,
  chapterCount: 0,
  wordCount: 0,
  archivedAt: null,
  createdAt: '2026-10-03T20:00:00.000Z',
  updatedAt: '2026-10-03T20:00:00.000Z',
};

/** A fresh Response per call: a body can be read only once. */
const json =
  (body: unknown, status = 200) =>
  () =>
    Promise.resolve(
      new Response(status === 204 ? null : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    );

describe('the stories client', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const lastCall = () => {
    const [url, init] = fetchMock.mock.calls.at(-1)!;
    return {
      url: String(url),
      method: init?.method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
  };

  it('lists the shelf, or the archive', async () => {
    fetchMock.mockImplementation(json({ stories: [story] }));
    expect(await listStories()).toEqual([story]);
    expect(lastCall()).toMatchObject({ url: '/api/stories', method: 'GET' });
    await listStories(true);
    expect(lastCall().url).toBe('/api/stories?archived=true');
  });

  it('gets, creates, updates and deletes by id, escaping the id', async () => {
    fetchMock.mockImplementation(json({ story }));
    expect(await getStory(story.id)).toEqual(story);
    expect(lastCall()).toMatchObject({ url: `/api/stories/${story.id}`, method: 'GET' });

    await getStory('../admin?x=1');
    expect(lastCall().url).toBe('/api/stories/..%2Fadmin%3Fx%3D1');

    fetchMock.mockImplementation(json({ story }, 201));
    expect(await createStory({ title: 'Mist', kind: 'novel' })).toEqual(story);
    expect(lastCall()).toMatchObject({
      url: '/api/stories',
      method: 'POST',
      body: { title: 'Mist', kind: 'novel' },
    });

    fetchMock.mockImplementation(json({ story: { ...story, title: 'New' } }));
    expect((await updateStory(story.id, { title: 'New' })).title).toBe('New');
    expect(lastCall()).toMatchObject({
      url: `/api/stories/${story.id}`,
      method: 'PATCH',
      body: { title: 'New' },
    });

    fetchMock.mockImplementation(json(undefined, 204));
    await expect(deleteStory(story.id)).resolves.toBeUndefined();
    expect(lastCall()).toMatchObject({ url: `/api/stories/${story.id}`, method: 'DELETE' });
    // The cast is kept as sketches unless the writer chose otherwise; only that choice travels (V13).
    await deleteStory(story.id, 'keep');
    expect(lastCall()).toMatchObject({ url: `/api/stories/${story.id}`, method: 'DELETE' });
    await deleteStory(story.id, 'delete');
    expect(lastCall()).toMatchObject({ url: `/api/stories/${story.id}?characters=delete`, method: 'DELETE' });
  });
});

describe('draftOf and diffStory', () => {
  it('takes the editable fields and sends back only what changed', () => {
    const draft = draftOf(story);
    expect(draft).toEqual({
      title: 'Mist',
      kind: 'novel',
      status: 'idea',
      synopsis: 'Original.',
      targetWords: '',
    });
    expect(diffStory(story, draft)).toEqual({});
    expect(diffStory(story, { ...draft, title: 'Mist and Light' })).toEqual({ title: 'Mist and Light' });
    expect(diffStory(story, { ...draft, kind: 'short_story', status: 'drafting' })).toEqual({
      kind: 'short_story',
      status: 'drafting',
    });
    expect(diffStory(story, { ...draft, synopsis: '' })).toEqual({ synopsis: '' });
  });

  it('trims the title first, so whitespace alone is not a change, and an emptied title shows as empty', () => {
    const draft = draftOf(story);
    expect(diffStory(story, { ...draft, title: '  Mist  ' })).toEqual({});
    expect(diffStory(story, { ...draft, title: '   ' })).toEqual({ title: '' });
  });
});

describe('the target length', () => {
  it('is read from the field as typed: empty for none, digits for a number, anything else refused', () => {
    expect(parseTargetWords('')).toBeNull();
    expect(parseTargetWords('   ')).toBeNull();
    expect(parseTargetWords('80000')).toBe(80000);
    expect(parseTargetWords(' 1 ')).toBe(1);
    for (const bad of ['0', '-5', '1.5', '80,000', 'eighty', '1e5', '10000001']) {
      expect(parseTargetWords(bad), bad).toBeUndefined();
    }
  });

  it('is part of the draft and the diff, and an unreadable one is left out', () => {
    expect(draftOf(story).targetWords).toBe('');
    expect(draftOf({ ...story, targetWords: 80000 }).targetWords).toBe('80000');
    const draft = draftOf(story);
    expect(diffStory(story, { ...draft, targetWords: '80000' })).toEqual({ targetWords: 80000 });
    expect(diffStory({ ...story, targetWords: 80000 }, { ...draft, targetWords: '' })).toEqual({
      targetWords: null,
    });
    expect(diffStory({ ...story, targetWords: 80000 }, { ...draft, targetWords: '80000' })).toEqual({});
    expect(diffStory(story, { ...draft, targetWords: 'lots' })).toEqual({});
  });
});

describe('the kind and status lists', () => {
  it('come from the content file and recognise their own members only', () => {
    expect(STORY_KINDS).toEqual(Object.keys(storyKinds));
    expect(STORY_STATUSES).toEqual(Object.keys(storyStatuses));
    for (const kind of STORY_KINDS) expect(isStoryKind(kind)).toBe(true);
    for (const status of STORY_STATUSES) expect(isStoryStatus(status)).toBe(true);
    expect(isStoryKind('poem')).toBe(false);
    expect(isStoryKind('__proto__')).toBe(false);
    expect(isStoryStatus('done')).toBe(false);
    expect(isStoryStatus('constructor')).toBe(false);
  });
});
