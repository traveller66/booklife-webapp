import { describe, expect, it } from 'vitest';
import { makeChapter, makeScene, makeStory } from '../test/fake-api';
import {
  bookNumbers,
  chapterMove,
  columnOf,
  columnsByChapter,
  columnsByPov,
  moveAcross,
  moveWithin,
  NO_POV,
  POV_COLOURS,
  povColour,
  povColumn,
  povMove,
  povOf,
  type Columns,
} from './corkboard';
import { stripBody, type ManuscriptChapter } from './manuscript';

const story = makeStory();
const one = makeChapter(story.id, { position: 1 });
const two = makeChapter(story.id, { position: 2 });
const three = makeChapter(story.id, { position: 3 });
const WREN = 'c0000000-0000-4000-8000-000000000001';
const ASH = 'c0000000-0000-4000-8000-000000000002';
const GONE = 'c0000000-0000-4000-8000-000000000009';
const a = makeScene(one, { position: 1, povCharacterId: WREN });
const b = makeScene(one, { position: 2, povCharacterId: null });
const c = makeScene(one, { position: 3, povCharacterId: ASH });
const d = makeScene(two, { position: 1, povCharacterId: WREN });
const e = makeScene(two, { position: 2, povCharacterId: GONE });
const chapters: ManuscriptChapter[] = [
  { ...one, scenes: [a, b, c].map(stripBody), wordCount: 0 },
  { ...two, scenes: [d, e].map(stripBody), wordCount: 0 },
  { ...three, scenes: [], wordCount: 0 },
];
const cast = [{ id: WREN }, { id: ASH }];

describe('the columns', () => {
  it('by chapter: each chapter in order with its scenes in order, an empty one included', () => {
    expect(columnsByChapter(chapters)).toEqual({
      order: [one.id, two.id, three.id],
      items: { [one.id]: [a.id, b.id, c.id], [two.id]: [d.id, e.id], [three.id]: [] },
    });
  });

  it('by point of view: the cast in order, then no point of view (which takes anyone no longer in the cast)', () => {
    expect(columnsByPov(chapters, cast)).toEqual({
      order: [`pov:${WREN}`, `pov:${ASH}`, NO_POV],
      items: { [`pov:${WREN}`]: [a.id, d.id], [`pov:${ASH}`]: [c.id], [NO_POV]: [b.id, e.id] },
    });
    expect(columnsByPov([], [])).toEqual({ order: [NO_POV], items: { [NO_POV]: [] } });
  });

  it('name a point of view’s column, and read the character back', () => {
    expect(povColumn(WREN)).toBe(`pov:${WREN}`);
    expect(povColumn(null)).toBe(NO_POV);
    expect(povOf(`pov:${WREN}`)).toBe(WREN);
    expect(povOf(NO_POV)).toBeNull();
    expect(povOf(one.id)).toBeNull();
  });

  it('find the column of a card or of a column, and nothing for anything else', () => {
    const columns = columnsByChapter(chapters);
    expect(columnOf(columns, b.id)).toBe(one.id);
    expect(columnOf(columns, two.id)).toBe(two.id);
    expect(columnOf(columns, 'nowhere')).toBeNull();
  });
});

describe('moving a card', () => {
  const columns = columnsByChapter(chapters);

  it('across: before the card it is over, or to the end of the column it is over', () => {
    expect(moveAcross(columns, b.id, e.id).items).toEqual({
      [one.id]: [a.id, c.id],
      [two.id]: [d.id, b.id, e.id],
      [three.id]: [],
    });
    expect(moveAcross(columns, b.id, three.id).items[three.id]).toEqual([b.id]);
    expect(moveAcross(columns, b.id, two.id).items[two.id]).toEqual([d.id, e.id, b.id]);
  });

  it('across: nothing changes within one column, for a column dragged, or for an unknown id', () => {
    expect(moveAcross(columns, a.id, c.id)).toBe(columns);
    expect(moveAcross(columns, one.id, two.id)).toBe(columns);
    expect(moveAcross(columns, 'nowhere', two.id)).toBe(columns);
    expect(moveAcross(columns, a.id, 'nowhere')).toBe(columns);
  });

  it('within: to where the card it is over stands, either way', () => {
    expect(moveWithin(columns, a.id, c.id).items[one.id]).toEqual([b.id, c.id, a.id]);
    expect(moveWithin(columns, c.id, a.id).items[one.id]).toEqual([c.id, a.id, b.id]);
  });

  it('within: nothing changes over itself, over another column’s card, over a column, or for an unknown id', () => {
    expect(moveWithin(columns, a.id, a.id)).toBe(columns);
    expect(moveWithin(columns, a.id, d.id)).toBe(columns);
    expect(moveWithin(columns, a.id, one.id)).toBe(columns);
    expect(moveWithin(columns, 'nowhere', a.id)).toBe(columns);
  });

  it('never changes the columns it was given', () => {
    const before = JSON.stringify(columns);
    moveAcross(columns, b.id, e.id);
    moveWithin(columns, a.id, c.id);
    expect(JSON.stringify(columns)).toBe(before);
  });
});

describe('what a drop asks of the API', () => {
  const before = columnsByChapter(chapters);

  it('on the chapter board: the new chapter and its order, or just the order', () => {
    expect(chapterMove(before, moveAcross(before, b.id, e.id), b.id)).toEqual({
      from: one.id,
      to: two.id,
      order: [d.id, b.id, e.id],
    });
    expect(chapterMove(before, moveWithin(before, a.id, c.id), a.id)).toEqual({
      from: one.id,
      to: one.id,
      order: [b.id, c.id, a.id],
    });
  });

  it('on the chapter board: nothing for a card put back where it was, or one not on the board', () => {
    expect(chapterMove(before, before, a.id)).toBeNull();
    expect(chapterMove(before, before, 'nowhere')).toBeNull();
  });

  it('on the point-of-view board: the new point of view, none included; nothing for the same row or no row', () => {
    const rows: Columns = columnsByPov(chapters, cast);
    expect(povMove(rows, `pov:${ASH}`, a.id)).toEqual({ pov: ASH });
    expect(povMove(rows, NO_POV, a.id)).toEqual({ pov: null });
    expect(povMove(rows, `pov:${WREN}`, b.id)).toEqual({ pov: WREN });
    expect(povMove(rows, `pov:${WREN}`, a.id)).toBeNull();
    expect(povMove(rows, null, a.id)).toBeNull();
    expect(povMove(rows, 'pov:not-in-the-cast', a.id)).toBeNull();
    expect(povMove(rows, NO_POV, 'nowhere')).toBeNull();
  });
});

describe('numbers and colours', () => {
  it('numbers every scene through the book, from 1', () => {
    const numbers = bookNumbers(chapters);
    expect([a, b, c, d, e].map((s) => numbers.get(s.id))).toEqual([1, 2, 3, 4, 5]);
  });

  it('gives the cast its colours in turn, and none to no point of view or a stranger', () => {
    const big = Array.from({ length: POV_COLOURS + 2 }, (_, i) => ({ id: `id-${i}` }));
    expect(povColour(big, 'id-0')).toBe(0);
    expect(povColour(big, 'id-7')).toBe(7);
    expect(povColour(big, 'id-8')).toBe(0);
    expect(povColour(big, null)).toBeNull();
    expect(povColour(big, GONE)).toBeNull();
  });
});
