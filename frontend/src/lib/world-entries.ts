import { entryKinds } from '../content/site';
import { api } from './api';

/**
 * The world-entries API, as functions. Types mirror the backend's `Entry`;
 * the labels for kinds live in content/site.ts with the rest of the words.
 * Everything in a world is read and added under `/api/worlds/:id/entries`
 * (without the write-ups), and one entry lives at `/api/entries/:id`.
 *
 * The database decides whether a parent is in the same world and whether a
 * move would put an entry inside itself; the pages only avoid offering such
 * a move (lib/world-tree.ts) and show the refusal if one comes back.
 */

export type EntryKind = keyof typeof entryKinds;

export const ENTRY_KINDS = Object.keys(entryKinds) as EntryKind[];

export interface EntrySummary {
  id: string;
  worldId: string;
  /** The entry it sits inside; null at the top of the world. */
  parentId: string | null;
  /** The Art Grab picture it shows; null for none. */
  artAssetId: string | null;
  kind: EntryKind;
  name: string;
  summary: string;
  createdAt: string;
  updatedAt: string;
}

export interface Entry extends EntrySummary {
  body: string;
}

export interface NewEntry {
  name: string;
  kind?: EntryKind;
  parentId?: string | null;
}

export interface EntryPatch {
  name?: string;
  kind?: EntryKind;
  summary?: string;
  body?: string;
  /** null moves the entry to the top of the world. */
  parentId?: string | null;
  /** null shows no picture. */
  artAssetId?: string | null;
}

export const ENTRY_NAME_MAX = 120;
export const ENTRY_SUMMARY_MAX = 2_000;
export const ENTRY_BODY_MAX = 100_000;

const inWorld = (worldId: string) => `/api/worlds/${encodeURIComponent(worldId)}/entries` as const;
const one = (id: string) => `/api/entries/${encodeURIComponent(id)}` as const;

export function listEntries(worldId: string): Promise<EntrySummary[]> {
  return api<{ entries: EntrySummary[] }>(inWorld(worldId)).then((data) => data.entries);
}

export function getEntry(id: string): Promise<Entry> {
  return api<{ entry: Entry }>(one(id)).then((data) => data.entry);
}

export function createEntry(worldId: string, input: NewEntry): Promise<Entry> {
  return api<{ entry: Entry }>(inWorld(worldId), { method: 'POST', body: input }).then((data) => data.entry);
}

export function updateEntry(id: string, patch: EntryPatch): Promise<Entry> {
  return api<{ entry: Entry }>(one(id), { method: 'PATCH', body: patch }).then((data) => data.entry);
}

export function deleteEntry(id: string): Promise<void> {
  return api<void>(one(id), { method: 'DELETE' });
}

/** The editable fields of an entry, as the form holds them. `parentId` is '' for the top. */
export interface EntryDraft {
  name: string;
  kind: EntryKind;
  parentId: string;
  summary: string;
  body: string;
}

export function draftOfEntry(entry: Entry): EntryDraft {
  return {
    name: entry.name,
    kind: entry.kind,
    parentId: entry.parentId ?? '',
    summary: entry.summary,
    body: entry.body,
  };
}

/**
 * What changed between the entry as loaded and the form: only those fields
 * are sent, so a save never overwrites something the writer did not touch.
 * The name is trimmed first, as the server would. Returns an empty object
 * when nothing changed.
 */
export function diffEntry(entry: Entry, draft: EntryDraft): EntryPatch {
  const patch: EntryPatch = {};
  const name = draft.name.trim();
  if (name !== entry.name) patch.name = name;
  if (draft.kind !== entry.kind) patch.kind = draft.kind;
  const parentId = draft.parentId === '' ? null : draft.parentId;
  if (parentId !== entry.parentId) patch.parentId = parentId;
  if (draft.summary !== entry.summary) patch.summary = draft.summary;
  if (draft.body !== entry.body) patch.body = draft.body;
  return patch;
}

export function isEntryKind(value: string): value is EntryKind {
  return (ENTRY_KINDS as string[]).includes(value);
}
