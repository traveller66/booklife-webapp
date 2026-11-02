import { api } from './api';
import type { Picture } from './art';
import type { StoryBeat } from './beats';
import type { Character } from './characters';
import type { WordsOnDay } from './goals';
import type { Chapter, Scene } from './manuscript';
import type { Note } from './notes';
import type { Relationship } from './relationships';
import type { Story } from './stories';
import type { Entry } from './world-entries';
import type { World } from './worlds';

/**
 * The export API, as one function, and the shape it answers with: a bundle
 * of everything a target holds, each piece as its own feature's API would
 * say it. Types mirror the backend's. The files are made from the bundle
 * on the page (lib/export-files.ts) and zipped there (lib/zip.ts); nothing
 * is sent anywhere.
 */

/** What can be exported: one story, every story, one character, everyone, or the whole workshop. */
export const EXPORT_TARGETS = ['story', 'stories', 'character', 'characters', 'everything'] as const;
export type ExportTarget = (typeof EXPORT_TARGETS)[number];

/** What the page asks for: a target and, for one story or one character, which one. */
export interface ExportChoice {
  target: ExportTarget;
  id?: string;
}

/** A chapter with its scenes, prose included. */
export interface ExportChapter extends Chapter {
  scenes: Scene[];
}

/** A world with everything in it. */
export interface WorldBundle {
  world: World;
  entries: Entry[];
}

/** A story with everything it holds. */
export interface StoryBundle {
  story: Story;
  chapters: ExportChapter[];
  characters: Character[];
  relationships: Relationship[];
  beats: StoryBeat[];
  notes: Note[];
  /** Without their bytes: title, kind, size and who they show. */
  pictures: Picture[];
}

/** The writer's targets and every day they wrote. */
export interface GoalsExport {
  timeZone: string;
  dailyTarget: number | null;
  weeklyTarget: number | null;
  days: WordsOnDay[];
}

/**
 * What an export holds. The lists outside `stories` hold only what no story
 * bundle holds: for a character export, the people asked for and their
 * ties; for the whole workshop, the sketches, the notes tied to no story
 * and the pictures kept with none. A story export's world rides in
 * `worlds`; the whole workshop brings every world and the goals.
 */
export interface ExportBundle {
  target: ExportTarget;
  stories: StoryBundle[];
  characters: Character[];
  relationships: Relationship[];
  pictures: Picture[];
  worlds: WorldBundle[];
  notes: Note[];
  goals: GoalsExport | null;
}

export function getExport(choice: ExportChoice): Promise<ExportBundle> {
  const query = new URLSearchParams({ target: choice.target });
  if (choice.id !== undefined) query.set('id', choice.id);
  return api<{ bundle: ExportBundle }>(`/api/export?${query.toString()}`).then((data) => data.bundle);
}

/* ------------------------------------------------------------------ pure helpers */

export function isExportTarget(value: string): value is ExportTarget {
  return (EXPORT_TARGETS as readonly string[]).includes(value);
}

/** True for a target that names one thing and so needs a choice of which. */
export function namesOne(target: ExportTarget): boolean {
  return target === 'story' || target === 'character';
}

/**
 * The item a link chose, from the page's address: `?story=…` or
 * `?character=…`, as the story and character pages link here. Null when
 * the address names neither.
 */
export function choiceFromSearch(search: string): ExportChoice | null {
  const params = new URLSearchParams(search);
  const story = params.get('story');
  if (story) return { target: 'story', id: story };
  const character = params.get('character');
  if (character) return { target: 'character', id: character };
  return null;
}
