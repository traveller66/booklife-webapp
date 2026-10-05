import { api, type ApiPath } from './api';

/**
 * The Notebook's API, as functions, and the pure helpers its pages share:
 * tags as typed, a note's heading, the edit form's draft and diff, and the
 * story a page belongs to. Types mirror the backend's `notes` feature.
 */

/** A note as a list shows it: the first lines of the body rather than all of it. */
export interface NoteSummary {
  id: string;
  storyId: string | null;
  storyTitle: string | null;
  title: string;
  excerpt: string;
  source: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Note extends Omit<NoteSummary, 'excerpt'> {
  body: string;
}

export interface TagCount {
  tag: string;
  count: number;
}

export interface NoteFilter {
  q?: string;
  tag?: string;
  storyId?: string;
}

export interface NewNote {
  title?: string;
  body?: string;
  source?: string;
  tags?: string[];
  storyId?: string | null;
}

export type NotePatch = NewNote;

export const NOTE_TITLE_MAX = 200;
export const NOTE_BODY_MAX = 50_000;
export const NOTE_SOURCE_MAX = 2_000;
export const TAG_MAX = 40;
export const TAGS_MAX = 20;
export const SEARCH_MAX = 200;

const one = (id: string): ApiPath => `/api/notes/${encodeURIComponent(id)}`;

/** The notes matching the filter, each part optional; `more` when the server held some back. */
export function listNotes(filter: NoteFilter = {}): Promise<{ notes: NoteSummary[]; more: boolean }> {
  const query = new URLSearchParams();
  if (filter.q) query.set('q', filter.q);
  if (filter.tag) query.set('tag', filter.tag);
  if (filter.storyId) query.set('storyId', filter.storyId);
  const search = query.toString();
  return api<{ notes: NoteSummary[]; more: boolean }>(search ? `/api/notes?${search}` : '/api/notes');
}

export function getNote(id: string): Promise<Note> {
  return api<{ note: Note }>(one(id)).then((data) => data.note);
}

export function createNote(input: NewNote): Promise<Note> {
  return api<{ note: Note }>('/api/notes', { method: 'POST', body: input }).then((data) => data.note);
}

export function updateNote(id: string, patch: NotePatch): Promise<Note> {
  return api<{ note: Note }>(one(id), { method: 'PATCH', body: patch }).then((data) => data.note);
}

export function deleteNote(id: string): Promise<void> {
  return api<void>(one(id), { method: 'DELETE' });
}

export function listTags(): Promise<TagCount[]> {
  return api<{ tags: TagCount[] }>('/api/notes/tags').then((data) => data.tags);
}

/**
 * The window event Jot sends after it saves a note, so a page that lists
 * notes (the Notebook behind the dialog) can read them again.
 */
export const NOTE_ADDED = 'booklife:note-added';

/* ------------------------------------------------------------------ pure helpers */

/** A tag as the server keeps it: lowercased, trimmed, single spaces. */
export function cleanTag(tag: string): string {
  return tag.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** "Dragons, old map , Dragons" → ['dragons', 'old map']: tags as typed, commas between. */
export function parseTags(text: string): string[] {
  return [
    ...new Set(
      text
        .split(',')
        .map(cleanTag)
        .filter((tag) => tag !== ''),
    ),
  ];
}

/** ['dragons', 'old map'] → "dragons, old map", for a field to edit. */
export function tagsText(tags: string[]): string {
  return tags.join(', ');
}

/** Why a field of tags cannot be saved, or null when it can. */
export function tagsProblem(text: string): string | null {
  const tags = parseTags(text);
  if (tags.length > TAGS_MAX) return `A note has at most ${TAGS_MAX} tags.`;
  if (tags.some((tag) => tag.length > TAG_MAX)) return `A tag is at most ${TAG_MAX} characters.`;
  return null;
}

const HEADING_MAX = 80;

/**
 * What a note is called in a list or at the top of its page: its title, or
 * else its first line of words, cut at a word near 80 characters.
 */
export function noteHeading(note: { title: string } & ({ body: string } | { excerpt: string })): string {
  const title = note.title.trim();
  if (title) return title;
  const text = 'body' in note ? note.body : note.excerpt;
  const line =
    text
      .split('\n')
      .find((l) => l.trim() !== '')
      ?.trim() ?? '';
  if (line.length <= HEADING_MAX) return line;
  const cut = line.slice(0, HEADING_MAX);
  const space = cut.lastIndexOf(' ');
  return `${(space > HEADING_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** True when there is something to save: a title or a body with more than spaces. */
export function hasWords(note: { title: string; body: string }): boolean {
  return /\S/.test(note.title) || /\S/.test(note.body);
}

/** The editable fields of a note, as the form holds them; the tags as one line. */
export interface NoteDraft {
  title: string;
  body: string;
  source: string;
  tags: string;
  /** '' for no story. */
  storyId: string;
}

export function draftOfNote(note: Note): NoteDraft {
  return {
    title: note.title,
    body: note.body,
    source: note.source,
    tags: tagsText(note.tags),
    storyId: note.storyId ?? '',
  };
}

/** What changed between the note as loaded and the form: only those fields are sent. */
export function diffNote(note: Note, draft: NoteDraft): NotePatch {
  const patch: NotePatch = {};
  if (draft.title !== note.title) patch.title = draft.title;
  if (draft.body !== note.body) patch.body = draft.body;
  if (draft.source !== note.source) patch.source = draft.source;
  const tags = parseTags(draft.tags);
  if (tags.join('\n') !== note.tags.join('\n')) patch.tags = tags;
  const storyId = draft.storyId === '' ? null : draft.storyId;
  if (storyId !== note.storyId) patch.storyId = storyId;
  return patch;
}

const STORY_PATH = /^\/stories\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(\/|$)/i;

/** The story a page belongs to, from its address ("/stories/<id>/write/…"), or null. */
export function storyIdFromPath(pathname: string): string | null {
  return STORY_PATH.exec(pathname)?.[1] ?? null;
}
