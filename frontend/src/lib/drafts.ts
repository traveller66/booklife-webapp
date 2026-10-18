import type { Scene, ScenePatch } from './manuscript';

/**
 * Words the server has not got yet, kept in the browser (step 33). While a
 * scene has unsaved changes the writing page remembers them here, and
 * forgets them the moment the server has them. If the workshop was away
 * when the writer left, or the tab closed mid-save, the next visit finds
 * the draft and offers it back. Only the title and the prose are kept, by
 * scene, on this device; sign-out forgets them all. Storage can be absent
 * or full (a private window, a strict setting), so every call is a
 * best effort that never throws.
 */

const PREFIX = 'booklife:draft:';

/** What is kept: the words that differed from the scene as last saved, and when. */
export interface Draft {
  patch: Pick<ScenePatch, 'title' | 'body'>;
  /** When the words were last typed, ISO. */
  at: string;
}

const key = (sceneId: string) => `${PREFIX}${sceneId}`;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Keeps the scene's unsaved words. Nothing but the title and the prose is kept. */
export function rememberDraft(sceneId: string, patch: ScenePatch, now: Date = new Date()): void {
  const kept: Draft['patch'] = {};
  if (patch.title !== undefined) kept.title = patch.title;
  if (patch.body !== undefined) kept.body = patch.body;
  if (Object.keys(kept).length === 0) {
    forgetDraft(sceneId);
    return;
  }
  try {
    storage()?.setItem(key(sceneId), JSON.stringify({ patch: kept, at: now.toISOString() } satisfies Draft));
  } catch {
    // Full or forbidden: the words are still in the box; nothing more can be done here.
  }
}

export function forgetDraft(sceneId: string): void {
  try {
    storage()?.removeItem(key(sceneId));
  } catch {
    // Nothing to forget, or nowhere to forget it from.
  }
}

/** Forgets every scene's draft on this device: for sign-out. */
export function forgetAllDrafts(): void {
  const store = storage();
  if (!store) return;
  try {
    const mine: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const name = store.key(i);
      if (name?.startsWith(PREFIX)) mine.push(name);
    }
    for (const name of mine) store.removeItem(name);
  } catch {
    // As above.
  }
}

/** The draft kept for a scene, or null when there is none or it is not one. A malformed one is forgotten. */
export function recallDraft(sceneId: string): Draft | null {
  let raw: string | null;
  try {
    raw = storage()?.getItem(key(sceneId)) ?? null;
  } catch {
    return null;
  }
  if (raw === null) return null;
  const draft = parseDraft(raw);
  if (!draft) forgetDraft(sceneId);
  return draft;
}

function parseDraft(raw: string): Draft | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const { patch, at } = value as { patch?: unknown; at?: unknown };
    if (typeof at !== 'string' || Number.isNaN(Date.parse(at))) return null;
    if (typeof patch !== 'object' || patch === null) return null;
    const { title, body } = patch as { title?: unknown; body?: unknown };
    if (title !== undefined && typeof title !== 'string') return null;
    if (body !== undefined && typeof body !== 'string') return null;
    if (title === undefined && body === undefined) return null;
    const kept: Draft['patch'] = {};
    if (title !== undefined) kept.title = title;
    if (body !== undefined) kept.body = body;
    return { patch: kept, at };
  } catch {
    return null;
  }
}

/**
 * The part of a draft the server still lacks: the title or the body where
 * it differs from the scene as the server has it now. Null when the server
 * has caught up (the words were saved after all, or from another device).
 */
export function worthRestoring(draft: Draft | null, scene: Pick<Scene, 'title' | 'body'>): Draft | null {
  if (!draft) return null;
  const patch: Draft['patch'] = {};
  if (draft.patch.title !== undefined && draft.patch.title !== scene.title) patch.title = draft.patch.title;
  if (draft.patch.body !== undefined && draft.patch.body !== scene.body) patch.body = draft.patch.body;
  return Object.keys(patch).length > 0 ? { patch, at: draft.at } : null;
}
