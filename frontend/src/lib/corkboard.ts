import type { ManuscriptChapter } from './manuscript';

/**
 * The corkboard's working parts, pure: the cards grouped into columns (a
 * chapter's, or a point of view's), a card moved between and within them
 * while it is dragged, and what a drop asks of the API. A column's id is its
 * chapter's id, or `pov:` and a character's id (`pov:none` for no point of
 * view yet); a card's id is its scene's.
 */

/** The cards of each column in order, and the columns in order. */
export interface Columns {
  order: string[];
  items: Record<string, string[]>;
}

export const NO_POV = 'pov:none';

/** The column id for a point of view (`null`: none yet). */
export const povColumn = (characterId: string | null) => (characterId ? `pov:${characterId}` : NO_POV);

/** The character a point-of-view column stands for, or null for none (and for any other id). */
export function povOf(column: string): string | null {
  return column.startsWith('pov:') && column !== NO_POV ? column.slice(4) : null;
}

/** A column per chapter, its scenes in order. */
export function columnsByChapter(chapters: ManuscriptChapter[]): Columns {
  return {
    order: chapters.map((c) => c.id),
    items: Object.fromEntries(chapters.map((c) => [c.id, c.scenes.map((s) => s.id)])),
  };
}

/**
 * A column per member of the cast, in the cast's order, and one for scenes
 * with no point of view yet (or one no longer in the cast); every column's
 * cards in the order of the book.
 */
export function columnsByPov(chapters: ManuscriptChapter[], cast: Array<{ id: string }>): Columns {
  const order = [...cast.map((c) => povColumn(c.id)), NO_POV];
  const items: Record<string, string[]> = Object.fromEntries(order.map((id) => [id, []]));
  for (const scene of chapters.flatMap((c) => c.scenes)) {
    const column = povColumn(scene.povCharacterId);
    (items[column] ?? items[NO_POV]!).push(scene.id);
  }
  return { order, items };
}

/** The column a card is in, or the id itself when it is a column's; null for neither. */
export function columnOf(columns: Columns, id: string): string | null {
  if (id in columns.items) return id;
  return columns.order.find((column) => columns.items[column]!.includes(id)) ?? null;
}

/**
 * The card moved into the column of whatever it is over: before that card,
 * or at the end when over the column itself. The same columns when it is
 * already in that column, or either id is unknown.
 */
export function moveAcross(columns: Columns, cardId: string, overId: string): Columns {
  const from = columnOf(columns, cardId);
  const to = columnOf(columns, overId);
  if (!from || !to || from === to || cardId in columns.items) return columns;
  const target = columns.items[to]!;
  const at = overId === to ? target.length : target.indexOf(overId);
  return {
    order: columns.order,
    items: {
      ...columns.items,
      [from]: columns.items[from]!.filter((id) => id !== cardId),
      [to]: [...target.slice(0, at), cardId, ...target.slice(at)],
    },
  };
}

/** The card moved to where the card it is over stands, in their one column; the same columns otherwise. */
export function moveWithin(columns: Columns, cardId: string, overId: string): Columns {
  const column = columnOf(columns, cardId);
  if (!column || cardId === overId || columnOf(columns, overId) !== column) return columns;
  const list = columns.items[column]!;
  const from = list.indexOf(cardId);
  const to = list.indexOf(overId);
  if (to < 0) return columns;
  const moved = [...list];
  moved.splice(from, 1);
  moved.splice(to, 0, cardId);
  return { order: columns.order, items: { ...columns.items, [column]: moved } };
}

/**
 * What a drop on the chapter board asks of the API: the scene moved to
 * another chapter first if it changed chapter, then that chapter's order.
 * Null when the card is where it started.
 */
export function chapterMove(
  before: Columns,
  after: Columns,
  sceneId: string,
): { from: string; to: string; order: string[] } | null {
  const from = columnOf(before, sceneId);
  const to = columnOf(after, sceneId);
  if (!from || !to) return null;
  const order = after.items[to]!;
  if (from === to && order.join() === before.items[from]!.join()) return null;
  return { from, to, order };
}

/** What a drop on the point-of-view board asks: the scene's new point of view, or null when it did not change. */
export function povMove(
  before: Columns,
  overColumn: string | null,
  sceneId: string,
): { pov: string | null } | null {
  const from = columnOf(before, sceneId);
  if (!from || !overColumn || overColumn === from || !(overColumn in before.items)) return null;
  return { pov: povOf(overColumn) };
}

/** Each scene's number in the book, from 1, across chapters. */
export function bookNumbers(chapters: ManuscriptChapter[]): Map<string, number> {
  return new Map(chapters.flatMap((c) => c.scenes).map((scene, index) => [scene.id, index + 1]));
}

/** How many colours the board has for points of view; the cast takes them in turn. */
export const POV_COLOURS = 8;

/** A character's colour on the board, 0 to 7 by their place in the cast; null for no point of view or one not in it. */
export function povColour(cast: Array<{ id: string }>, characterId: string | null): number | null {
  const index = characterId ? cast.findIndex((c) => c.id === characterId) : -1;
  return index < 0 ? null : index % POV_COLOURS;
}
