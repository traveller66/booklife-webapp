import { storyKinds, storyStatuses } from '../content/site';
import { api } from './api';

/**
 * The stories API, as functions. Types mirror the backend's `Story`; the
 * labels for kinds and statuses live in content/site.ts with the rest of
 * the words.
 */

export type StoryKind = keyof typeof storyKinds;
export type StoryStatus = keyof typeof storyStatuses;

export const STORY_KINDS = Object.keys(storyKinds) as StoryKind[];
export const STORY_STATUSES = Object.keys(storyStatuses) as StoryStatus[];

export interface Story {
  id: string;
  worldId: string | null;
  title: string;
  kind: StoryKind;
  status: StoryStatus;
  synopsis: string;
  /** The length aimed for, in words; null when the writer has not said. */
  targetWords: number | null;
  /** Counted from the manuscript by the server. */
  chapterCount: number;
  wordCount: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NewStory {
  title: string;
  kind?: StoryKind;
  status?: StoryStatus;
  synopsis?: string;
}

/** The fields a writer can change on the story page. `archived` puts it away or brings it back. */
export interface StoryPatch {
  title?: string;
  kind?: StoryKind;
  status?: StoryStatus;
  synopsis?: string;
  /** null clears the target. */
  targetWords?: number | null;
  archived?: boolean;
  /** The world it is set in; null takes it out of any world. */
  worldId?: string | null;
}

export const TITLE_MAX = 200;
export const SYNOPSIS_MAX = 20_000;
export const TARGET_WORDS_MAX = 10_000_000;

export function listStories(archived = false): Promise<Story[]> {
  const path = archived ? '/api/stories?archived=true' : '/api/stories';
  return api<{ stories: Story[] }>(path).then((data) => data.stories);
}

export function getStory(id: string): Promise<Story> {
  return api<{ story: Story }>(`/api/stories/${encodeURIComponent(id)}`).then((data) => data.story);
}

export function createStory(input: NewStory): Promise<Story> {
  return api<{ story: Story }>('/api/stories', { method: 'POST', body: input }).then((data) => data.story);
}

export function updateStory(id: string, patch: StoryPatch): Promise<Story> {
  return api<{ story: Story }>(`/api/stories/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: patch,
  }).then((data) => data.story);
}

/** What happens to a story's cast when the story goes: kept as sketches (the default), or deleted with it. */
export type CastFate = 'keep' | 'delete';

export function deleteStory(id: string, cast: CastFate = 'keep'): Promise<void> {
  return api<void>(`/api/stories/${encodeURIComponent(id)}${cast === 'delete' ? '?characters=delete' : ''}`, {
    method: 'DELETE',
  });
}

/** The editable fields of a story, as the form holds them. */
export interface StoryDraft {
  title: string;
  kind: StoryKind;
  status: StoryStatus;
  synopsis: string;
  /** As typed: digits, or empty for no target. */
  targetWords: string;
}

export function draftOf(story: Story): StoryDraft {
  return {
    title: story.title,
    kind: story.kind,
    status: story.status,
    synopsis: story.synopsis,
    targetWords: story.targetWords == null ? '' : String(story.targetWords),
  };
}

/**
 * The target as typed, read: null for an empty field, the whole number for
 * digits in range, and undefined for anything else (the form refuses that
 * before saving).
 */
export function parseTargetWords(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed)) return undefined;
  const value = Number(trimmed);
  if (value < 1 || value > TARGET_WORDS_MAX) return undefined;
  return value;
}

/**
 * What changed between the story as loaded and the form: only those fields
 * are sent, so a save never overwrites something the writer did not touch.
 * The title is trimmed first, as the server would; a target that cannot be
 * read is left out (the form refuses it). Returns an empty object when
 * nothing changed.
 */
export function diffStory(story: Story, draft: StoryDraft): StoryPatch {
  const patch: StoryPatch = {};
  const title = draft.title.trim();
  if (title !== story.title) patch.title = title;
  if (draft.kind !== story.kind) patch.kind = draft.kind;
  if (draft.status !== story.status) patch.status = draft.status;
  if (draft.synopsis !== story.synopsis) patch.synopsis = draft.synopsis;
  const target = parseTargetWords(draft.targetWords);
  if (target !== undefined && target !== story.targetWords) patch.targetWords = target;
  return patch;
}

export function isStoryKind(value: string): value is StoryKind {
  return (STORY_KINDS as string[]).includes(value);
}

export function isStoryStatus(value: string): value is StoryStatus {
  return (STORY_STATUSES as string[]).includes(value);
}
