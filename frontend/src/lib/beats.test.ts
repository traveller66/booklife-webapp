import { afterEach, describe, expect, it } from 'vitest';
import { findBeat } from '../content/beats';
import { fakeApi, makeChapter, makeScene, makeStory, type FakeApi } from '../test/fake-api';
import {
  beatsByKey,
  clearBeat,
  describePlace,
  listBeats,
  placeBeat,
  saveBeat,
  type StoryBeat,
} from './beats';
import { stripBody } from './manuscript';

describe('the beats API functions', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  it('read the sheet, save a note and a scene, and clear a beat', async () => {
    const story = makeStory();
    const chapter = makeChapter(story.id);
    const scene = makeScene(chapter);
    api = fakeApi({ stories: [story], chapters: [chapter], scenes: [scene] });

    expect(await listBeats(story.id)).toEqual([]);
    expect(api.calls[0]).toEqual({ method: 'GET', url: `/api/stories/${story.id}/beats` });

    const noted = await saveBeat(story.id, 'catalyst', { note: 'The cyclone.' });
    expect(noted).toMatchObject({ storyId: story.id, beat: 'catalyst', note: 'The cyclone.', sceneId: null });
    expect(api.calls.at(-1)).toEqual({
      method: 'PUT',
      url: `/api/stories/${story.id}/beats/catalyst`,
      body: { note: 'The cyclone.' },
    });
    const linked = await saveBeat(story.id, 'catalyst', { sceneId: scene.id });
    expect(linked).toMatchObject({ id: noted.id, note: 'The cyclone.', sceneId: scene.id });
    expect((await listBeats(story.id)).map((b) => b.beat)).toEqual(['catalyst']);

    await expect(
      saveBeat(story.id, 'finale', { sceneId: '00000000-0000-4000-8000-999999999999' }),
    ).rejects.toMatchObject({
      kind: 'invalid',
      issues: [{ path: 'sceneId', message: 'That scene is not in this story.' }],
    });

    await clearBeat(story.id, 'catalyst');
    expect(api.calls.at(-1)).toEqual({ method: 'DELETE', url: `/api/stories/${story.id}/beats/catalyst` });
    expect(await listBeats(story.id)).toEqual([]);
    await expect(clearBeat(story.id, 'catalyst')).rejects.toMatchObject({ kind: 'not_found' });
  });

  it('escape ids in addresses', async () => {
    api = fakeApi([]);
    await expect(listBeats('a/b')).rejects.toMatchObject({ kind: 'not_found' });
    expect(api.calls[0]?.url).toBe('/api/stories/a%2Fb/beats');
  });
});

describe('beatsByKey', () => {
  it('indexes the sheet by beat', () => {
    const row = { beat: 'midpoint' } as StoryBeat;
    expect(beatsByKey([row]).get('midpoint')).toBe(row);
    expect(beatsByKey([row]).get('catalyst')).toBeUndefined();
    expect(beatsByKey([]).size).toBe(0);
  });
});

describe('placeBeat', () => {
  const catalyst = findBeat('catalyst')!; // 10–12%
  const midpoint = findBeat('midpoint')!; // 45–55%
  const story = makeStory();
  const chapter = makeChapter(story.id);
  const at = (wordsBefore: number, wordCount: number) => ({
    wordsBefore,
    scene: { ...stripBody(makeScene(chapter)), wordCount },
  });

  it('measures the scene’s middle against the target while the draft is shorter', () => {
    // 10,000 words before, a 2,000-word scene: middle at 11,000 of 100,000 = 11%.
    expect(placeBeat(catalyst, at(10_000, 2_000), 20_000, 100_000)).toEqual({
      percent: 11,
      verdict: 'on_time',
      offBy: 0,
      measure: 'target',
    });
  });

  it('measures against the draft once it is longer than the target, or there is no target', () => {
    expect(placeBeat(midpoint, at(40_000, 2_000), 80_000, 50_000)).toEqual({
      percent: 51,
      verdict: 'on_time',
      offBy: 0,
      measure: 'draft',
    });
    expect(placeBeat(midpoint, at(0, 1_000), 1_000, null)).toEqual({
      percent: 50,
      verdict: 'on_time',
      offBy: 0,
      measure: 'draft',
    });
  });

  it('says early or late, and by how many points', () => {
    expect(placeBeat(catalyst, at(2_000, 1_000), 10_000, 100_000)).toMatchObject({
      percent: 3,
      verdict: 'early',
      offBy: 7,
    });
    expect(placeBeat(catalyst, at(30_000, 1_000), 40_000, 100_000)).toMatchObject({
      percent: 31,
      verdict: 'late',
      offBy: 19,
    });
    expect(placeBeat(midpoint, at(95_000, 10_000), 100_000, 100_000)).toMatchObject({
      percent: 100,
      verdict: 'late',
    });
  });

  it('has nothing to say with no words and no target', () => {
    expect(placeBeat(catalyst, at(0, 0), 0, null)).toBeNull();
    expect(placeBeat(catalyst, at(0, 0), 0, 0)).toBeNull();
    expect(placeBeat(catalyst, at(0, 0), 0, 80_000)).toMatchObject({ percent: 0, verdict: 'early' });
  });
});

describe('describePlace', () => {
  it('writes the usual place as a range of the book', () => {
    expect(describePlace(findBeat('opening_image')!)).toBe('0–1%');
    expect(describePlace(findBeat('midpoint')!)).toBe('45–55%');
  });
});
