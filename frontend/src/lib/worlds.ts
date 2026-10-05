import { api } from './api';
import type { StoryStatus } from './stories';

/**
 * The worlds API, as functions. Types mirror the backend's `World`. A world
 * belongs to the writer, not to one story; a story is placed in a world from
 * the stories API (`updateStory(id, { worldId })`).
 */

export interface World {
  id: string;
  name: string;
  description: string;
  /** The laws of the place: magic, technology, physics, politics. */
  rules: string;
  entryCount: number;
  storyCount: number;
  createdAt: string;
  updatedAt: string;
}

/** A story set in a world, as the world's page lists it. */
export interface StoryInWorld {
  id: string;
  title: string;
  status: StoryStatus;
  archived: boolean;
}

export interface NewWorld {
  name: string;
  description?: string;
  rules?: string;
}

export interface WorldPatch {
  name?: string;
  description?: string;
  rules?: string;
}

export const WORLD_NAME_MAX = 120;
export const WORLD_DESCRIPTION_MAX = 20_000;
export const WORLD_RULES_MAX = 50_000;

const one = (id: string) => `/api/worlds/${encodeURIComponent(id)}` as const;

export function listWorlds(): Promise<World[]> {
  return api<{ worlds: World[] }>('/api/worlds').then((data) => data.worlds);
}

/** The world and the stories set in it. */
export function getWorld(id: string): Promise<{ world: World; stories: StoryInWorld[] }> {
  return api<{ world: World; stories: StoryInWorld[] }>(one(id));
}

export function createWorld(input: NewWorld): Promise<World> {
  return api<{ world: World }>('/api/worlds', { method: 'POST', body: input }).then((data) => data.world);
}

export function updateWorld(id: string, patch: WorldPatch): Promise<World> {
  return api<{ world: World }>(one(id), { method: 'PATCH', body: patch }).then((data) => data.world);
}

export function deleteWorld(id: string): Promise<void> {
  return api<void>(one(id), { method: 'DELETE' });
}

/** The editable fields of a world, as the form holds them. */
export interface WorldDraft {
  name: string;
  description: string;
  rules: string;
}

export function draftOfWorld(world: World): WorldDraft {
  return { name: world.name, description: world.description, rules: world.rules };
}

/**
 * What changed between the world as loaded and the form: only those fields
 * are sent. The name is trimmed first, as the server would. Returns an empty
 * object when nothing changed.
 */
export function diffWorld(world: World, draft: WorldDraft): WorldPatch {
  const patch: WorldPatch = {};
  const name = draft.name.trim();
  if (name !== world.name) patch.name = name;
  if (draft.description !== world.description) patch.description = draft.description;
  if (draft.rules !== world.rules) patch.rules = draft.rules;
  return patch;
}

/** "3 entries", "1 entry", "no entries yet", worded like describeChapters. */
export function describeEntries(count: number): string {
  if (count <= 0) return 'no entries yet';
  return `${count.toLocaleString('en-GB')} ${count === 1 ? 'entry' : 'entries'}`;
}

/** "2 stories", "1 story", "no stories yet". */
export function describeStoriesSetHere(count: number): string {
  if (count <= 0) return 'no stories yet';
  return `${count.toLocaleString('en-GB')} ${count === 1 ? 'story' : 'stories'}`;
}
