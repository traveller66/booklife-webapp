import { afterEach, describe, expect, it } from 'vitest';
import { fakeApi, makeChapter, makeScene, makeStory, type FakeApi } from '../test/fake-api';
import {
  chapterLabel,
  createChapter,
  createScene,
  deleteChapter,
  deleteScene,
  detailsOf,
  diffSceneDetails,
  getManuscript,
  getProse,
  getScene,
  isSceneStatus,
  isTension,
  locateScene,
  manuscriptScenes,
  manuscriptWords,
  moveItem,
  reorderChapters,
  reorderScenes,
  sceneLabel,
  scenesInOrder,
  stripBody,
  updateChapter,
  updateScene,
  SCENE_STATUSES,
  withScene,
  type ManuscriptChapter,
} from './manuscript';

const story = makeStory({ title: 'Mist' });
const one = makeChapter(story.id, { position: 1, title: 'One' });
const two = makeChapter(story.id, { position: 2 });
const a = makeScene(one, { position: 1, title: 'Lane', body: 'one two three' });
const b = makeScene(one, { position: 2, body: 'four five' });
const c = makeScene(two, { position: 1, body: 'six' });

function tree(): ManuscriptChapter[] {
  return [
    { ...one, scenes: [stripBody(a), stripBody(b)], wordCount: 5 },
    { ...two, scenes: [stripBody(c)], wordCount: 1 },
  ];
}

describe('the manuscript API functions', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  it('read the tree, add and change and remove chapters and scenes, and reorder both', async () => {
    api = fakeApi({ stories: [story], chapters: [one, two], scenes: [a, b, c] });

    expect(await getManuscript(story.id)).toEqual(tree());
    expect(api.calls[0]).toEqual({ method: 'GET', url: `/api/stories/${story.id}/manuscript` });

    const three = await createChapter(story.id, { title: 'Three' });
    expect(three).toMatchObject({ storyId: story.id, position: 3, title: 'Three' });
    expect(api.calls.at(-1)).toEqual({
      method: 'POST',
      url: `/api/stories/${story.id}/chapters`,
      body: { title: 'Three' },
    });
    const four = await createChapter(story.id);
    expect(four.title).toBe('');
    expect(api.calls.at(-1)?.body).toEqual({});

    expect((await updateChapter(three.id, { summary: 'S' })).summary).toBe('S');
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/chapters/${three.id}`,
      body: { summary: 'S' },
    });

    const scene = await createScene(three.id, { title: 'New', body: 'a b' });
    expect(scene).toMatchObject({
      chapterId: three.id,
      position: 1,
      title: 'New',
      body: 'a b',
      wordCount: 2,
    });
    expect(api.calls.at(-1)?.url).toBe(`/api/chapters/${three.id}/scenes`);
    expect((await createScene(three.id)).body).toBe('');

    expect(await getScene(scene.id)).toEqual(scene);
    const written = await updateScene(scene.id, { body: 'a b c d' });
    expect(written.wordCount).toBe(4);
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/scenes/${scene.id}`,
      body: { body: 'a b c d' },
    });

    const moved = await updateScene(scene.id, { chapterId: one.id });
    expect(moved).toMatchObject({ chapterId: one.id, position: 3 });

    const reordered = await reorderChapters(story.id, [two.id, three.id, one.id, four.id]);
    expect(reordered.map((ch) => ch.id)).toEqual([two.id, three.id, one.id, four.id]);
    expect(api.calls.at(-1)).toEqual({
      method: 'PUT',
      url: `/api/stories/${story.id}/chapters/order`,
      body: { order: [two.id, three.id, one.id, four.id] },
    });
    const scenes = await reorderScenes(one.id, [scene.id, b.id, a.id]);
    expect(scenes.map((s) => s.id)).toEqual([scene.id, b.id, a.id]);
    expect(scenes[0]).not.toHaveProperty('body');

    await deleteScene(scene.id);
    expect(api.calls.at(-1)).toEqual({ method: 'DELETE', url: `/api/scenes/${scene.id}` });
    await deleteChapter(three.id);
    expect(api.calls.at(-1)).toEqual({ method: 'DELETE', url: `/api/chapters/${three.id}` });
    expect(api.chapters.map((ch) => ch.id)).not.toContain(three.id);
  });

  it('escape ids in addresses', async () => {
    api = fakeApi({ stories: [story] });
    await expect(getManuscript('a/b?c')).rejects.toMatchObject({ kind: 'not_found' });
    expect(api.calls[0]?.url).toBe('/api/stories/a%2Fb%3Fc/manuscript');
    await expect(getScene('x y')).rejects.toMatchObject({ kind: 'not_found' });
    expect(api.calls.at(-1)?.url).toBe('/api/scenes/x%20y');
    await expect(getProse('../x')).rejects.toMatchObject({ kind: 'not_found' });
    expect(api.calls.at(-1)?.url).toBe('/api/stories/..%2Fx/manuscript/prose');
  });

  it('read the prose: chapters in order, each scene’s words in order, nothing else', async () => {
    // Rows of its own: the test above reorders the shared ones in place.
    const first = makeChapter(story.id, { position: 1, title: 'One' });
    const second = makeChapter(story.id, { position: 2 });
    const lane = makeScene(first, { position: 1, title: 'Lane', body: 'one two three' });
    const after = makeScene(first, { position: 2, body: 'four five' });
    const night = makeScene(second, { position: 1, body: 'six' });
    api = fakeApi({ stories: [story], chapters: [second, first], scenes: [after, night, lane] });
    expect(await getProse(story.id)).toEqual([
      {
        id: first.id,
        position: 1,
        title: 'One',
        scenes: [
          { id: lane.id, position: 1, title: 'Lane', body: 'one two three' },
          { id: after.id, position: 2, title: '', body: 'four five' },
        ],
      },
      {
        id: second.id,
        position: 2,
        title: '',
        scenes: [{ id: night.id, position: 1, title: '', body: 'six' }],
      },
    ]);
    expect(api.calls).toEqual([{ method: 'GET', url: `/api/stories/${story.id}/manuscript/prose` }]);
  });
});

describe('the pure helpers', () => {
  it('sum words and scenes across the book', () => {
    expect(manuscriptWords(tree())).toBe(6);
    expect(manuscriptScenes(tree())).toBe(3);
    expect(manuscriptWords([])).toBe(0);
    expect(manuscriptScenes([])).toBe(0);
  });

  it('name untitled chapters and scenes by their number', () => {
    expect(chapterLabel({ title: 'One' }, 0)).toBe('One');
    expect(chapterLabel({ title: '' }, 3)).toBe('Chapter 4');
    expect(chapterLabel({ title: '   ' }, 0)).toBe('Chapter 1');
    expect(sceneLabel({ title: 'Lane' }, 0)).toBe('Lane');
    expect(sceneLabel({ title: '' }, 1)).toBe('Scene 2');
  });

  it('move an item up or down and refuse to fall off the ends', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moveItem(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
    expect(moveItem(['a', 'b', 'c'], 7, 1)).toEqual(['a', 'b', 'c']);
    const list = ['a', 'b'];
    expect(moveItem(list, 0, 1)).not.toBe(list);
    expect(list).toEqual(['a', 'b']);
  });

  it('list scenes in reading order and locate one with its neighbours and the words before it', () => {
    expect(scenesInOrder(tree()).map((s) => s.id)).toEqual([a.id, b.id, c.id]);
    const first = locateScene(tree(), a.id)!;
    expect(first.chapterIndex).toBe(0);
    expect(first.sceneIndex).toBe(0);
    expect(first.previous).toBeNull();
    expect(first.next?.id).toBe(b.id);
    expect(first.wordsBefore).toBe(0);
    const last = locateScene(tree(), c.id)!;
    expect(last.chapter.id).toBe(two.id);
    expect(last.chapterIndex).toBe(1);
    expect(last.sceneIndex).toBe(0);
    expect(last.previous?.id).toBe(b.id);
    expect(last.next).toBeNull();
    expect(last.wordsBefore).toBe(5);
    expect(locateScene(tree(), 'nowhere')).toBeNull();
  });

  it('replace one scene in the tree and re-sum its chapter, leaving the rest alone', () => {
    const before = tree();
    const after = withScene(before, { ...stripBody(b), title: 'Renamed', wordCount: 100 });
    expect(after[0]!.scenes[1]).toMatchObject({ title: 'Renamed', wordCount: 100 });
    expect(after[0]!.wordCount).toBe(103);
    expect(after[1]).toBe(before[1]);
    expect(before[0]!.wordCount).toBe(5);
    expect(withScene(before, { ...stripBody(c), chapterId: 'elsewhere' })).toEqual(before);
    expect(withScene(before, { ...stripBody(c), id: 'unknown' })).toEqual(before);
  });

  it('strip the prose from a scene', () => {
    expect(stripBody(a)).not.toHaveProperty('body');
    expect(stripBody(a).wordCount).toBe(3);
  });

  it('know the five tensions', () => {
    for (const t of [1, 2, 3, 4, 5]) expect(isTension(t)).toBe(true);
    for (const t of [0, 6, 2.5, -1]) expect(isTension(t)).toBe(false);
  });

  it('know the five statuses, in the order a scene goes through them', () => {
    expect(SCENE_STATUSES).toEqual(['to_do', 'in_progress', 'first_draft', 'revised', 'done']);
    for (const s of SCENE_STATUSES) expect(isSceneStatus(s)).toBe(true);
    for (const s of [
      '',
      'Done',
      'DONE',
      'draft',
      ' done',
      'done ',
      "done' OR '1'='1",
      '__proto__',
      'toString',
    ])
      expect(isSceneStatus(s)).toBe(false);
  });

  it('give a scene’s details as the form holds them, a missing status as nothing chosen', () => {
    const scene = stripBody(makeScene(one, { status: 'first_draft', tension: 3 }));
    expect(detailsOf(scene)).toMatchObject({ status: 'first_draft', tension: '3' });
    expect(detailsOf({ ...scene, status: null })).toMatchObject({ status: '' });
  });

  it('send a status only when it changed, and nothing chosen as null', () => {
    const scene = stripBody(makeScene(one, { status: 'in_progress' }));
    const draft = detailsOf(scene);
    expect(diffSceneDetails(scene, draft)).toEqual({});
    expect(diffSceneDetails(scene, { ...draft, status: 'done' })).toEqual({ status: 'done' });
    expect(diffSceneDetails(scene, { ...draft, status: '' })).toEqual({ status: null });
    expect(diffSceneDetails({ ...scene, status: null }, { ...draft, status: '' })).toEqual({});
  });

  it('never send a status the API does not know, whatever the form was handed', () => {
    const scene = stripBody(makeScene(one));
    for (const status of ['Done', 'finished', "'; DROP TABLE scenes; --", '<b>done</b>'])
      expect(diffSceneDetails(scene, { ...detailsOf(scene), status })).toEqual({});
  });
});
