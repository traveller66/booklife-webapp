import { api } from './api';
import { titleCase } from './text';

/**
 * The manuscript API, as functions: chapters, scenes, and the one read that
 * returns the whole tree. Types mirror the backend's. A chapter belongs to a
 * story (`/api/stories/:id/chapters`), a scene to a chapter
 * (`/api/chapters/:id/scenes`); one of either lives at its own address.
 * Pure helpers for the tree live at the bottom, tested in plain Node.
 */

export interface Chapter {
  id: string;
  storyId: string;
  position: number;
  title: string;
  summary: string;
  createdAt: string;
  updatedAt: string;
}

/** Where a scene has got to (V11), in order; the stamp on its card. Keys match the API. */
export const SCENE_STATUSES = ['to_do', 'in_progress', 'first_draft', 'revised', 'done'] as const;
export type SceneStatus = (typeof SCENE_STATUSES)[number];

/** A scene as the tree and the outline see it: everything but the prose. */
export interface SceneSummary {
  id: string;
  storyId: string;
  chapterId: string;
  position: number;
  title: string;
  summary: string;
  goal: string;
  location: string;
  povCharacterId: string | null;
  /** 1 (calm) to 5 (crisis), or null until the writer says. */
  tension: number | null;
  /** Where it has got to, or null until the writer says. */
  status: SceneStatus | null;
  wordCount: number;
  createdAt: string;
  updatedAt: string;
}

/** The whole scene, prose included: what the writing page opens. */
export interface Scene extends SceneSummary {
  body: string;
}

export interface ManuscriptChapter extends Chapter {
  scenes: SceneSummary[];
  wordCount: number;
}

/** A scene as a download of the book needs it: its place, its title and its prose. */
export interface ProseScene {
  id: string;
  position: number;
  title: string;
  body: string;
}

/** A chapter with its scenes' prose, in reading order: what a download of the book is made from. */
export interface ProseChapter {
  id: string;
  position: number;
  title: string;
  scenes: ProseScene[];
}

export interface ChapterPatch {
  title?: string;
  summary?: string;
}

export interface NewScene {
  title?: string;
  summary?: string;
  goal?: string;
  location?: string;
  povCharacterId?: string | null;
  tension?: number | null;
  status?: SceneStatus | null;
  body?: string;
}

/** Any field of a scene; `chapterId` moves it to the end of that chapter. */
export interface ScenePatch extends NewScene {
  chapterId?: string;
}

export const CHAPTER_TITLE_MAX = 200;
export const CHAPTER_SUMMARY_MAX = 5_000;
export const SCENE_TITLE_MAX = 200;
export const SCENE_SUMMARY_MAX = 5_000;
export const SCENE_GOAL_MAX = 2_000;
export const SCENE_LOCATION_MAX = 200;
export const SCENE_BODY_MAX = 200_000;
export const TENSIONS = [1, 2, 3, 4, 5] as const;

// Every address is built here, as a full `/api/...` path, so the security
// test can see that nothing else is ever called.
const enc = encodeURIComponent;
const manuscriptOf = (storyId: string) => `/api/stories/${enc(storyId)}/manuscript` as const;
const proseOf = (storyId: string) => `/api/stories/${enc(storyId)}/manuscript/prose` as const;
const chaptersOf = (storyId: string) => `/api/stories/${enc(storyId)}/chapters` as const;
const chapterOrderOf = (storyId: string) => `/api/stories/${enc(storyId)}/chapters/order` as const;
const chapter = (id: string) => `/api/chapters/${enc(id)}` as const;
const scenesOf = (chapterId: string) => `/api/chapters/${enc(chapterId)}/scenes` as const;
const sceneOrderOf = (chapterId: string) => `/api/chapters/${enc(chapterId)}/scenes/order` as const;
const scene = (id: string) => `/api/scenes/${enc(id)}` as const;

export function getManuscript(storyId: string): Promise<ManuscriptChapter[]> {
  return api<{ chapters: ManuscriptChapter[] }>(manuscriptOf(storyId)).then((data) => data.chapters);
}

/** The whole book with every scene's prose, in reading order: what a download is made from. */
export function getProse(storyId: string): Promise<ProseChapter[]> {
  return api<{ chapters: ProseChapter[] }>(proseOf(storyId)).then((data) => data.chapters);
}

export function createChapter(storyId: string, input: ChapterPatch = {}): Promise<Chapter> {
  return api<{ chapter: Chapter }>(chaptersOf(storyId), { method: 'POST', body: input }).then(
    (data) => data.chapter,
  );
}

export function updateChapter(id: string, patch: ChapterPatch): Promise<Chapter> {
  return api<{ chapter: Chapter }>(chapter(id), { method: 'PATCH', body: patch }).then(
    (data) => data.chapter,
  );
}

export function deleteChapter(id: string): Promise<void> {
  return api<void>(chapter(id), { method: 'DELETE' });
}

/** Every chapter of the story, in the new order; answers with the renumbered manuscript. */
export function reorderChapters(storyId: string, order: string[]): Promise<ManuscriptChapter[]> {
  return api<{ chapters: ManuscriptChapter[] }>(chapterOrderOf(storyId), {
    method: 'PUT',
    body: { order },
  }).then((data) => data.chapters);
}

export function createScene(chapterId: string, input: NewScene = {}): Promise<Scene> {
  return api<{ scene: Scene }>(scenesOf(chapterId), { method: 'POST', body: input }).then(
    (data) => data.scene,
  );
}

export function getScene(id: string): Promise<Scene> {
  return api<{ scene: Scene }>(scene(id)).then((data) => data.scene);
}

export function updateScene(id: string, patch: ScenePatch): Promise<Scene> {
  return api<{ scene: Scene }>(scene(id), { method: 'PATCH', body: patch }).then((data) => data.scene);
}

export function deleteScene(id: string): Promise<void> {
  return api<void>(scene(id), { method: 'DELETE' });
}

/** Every scene of the chapter, in the new order; answers with the renumbered scenes. */
export function reorderScenes(chapterId: string, order: string[]): Promise<SceneSummary[]> {
  return api<{ scenes: SceneSummary[] }>(sceneOrderOf(chapterId), {
    method: 'PUT',
    body: { order },
  }).then((data) => data.scenes);
}

/* ------------------------------------------------------------------ pure helpers */

/** How long after the last keystroke the writing page saves the words. */
export const AUTOSAVE_DELAY_MS = 1500;

/** The title and body as they differ from the scene as last saved; the title trimmed, as the server would. */
export function diffProse(scene: Pick<Scene, 'title' | 'body'>, title: string, body: string): ScenePatch {
  const patch: ScenePatch = {};
  if (title.trim() !== scene.title) patch.title = title.trim();
  if (body !== scene.body) patch.body = body;
  return patch;
}

/** The words in the whole manuscript. */
export function manuscriptWords(chapters: ManuscriptChapter[]): number {
  return chapters.reduce((sum, chapter) => sum + chapter.wordCount, 0);
}

/** The scenes in the whole manuscript. */
export function manuscriptScenes(chapters: ManuscriptChapter[]): number {
  return chapters.reduce((sum, chapter) => sum + chapter.scenes.length, 0);
}

/** "Chapter 3" for an untitled chapter, its title in title case otherwise (the stored text stays as typed). `index` counts from 0. */
export function chapterLabel(chapter: Pick<Chapter, 'title'>, index: number): string {
  return chapter.title.trim() === '' ? `Chapter ${index + 1}` : titleCase(chapter.title);
}

/** "Scene 2" for an untitled scene, its title in title case otherwise (the stored text stays as typed). `index` counts from 0. */
export function sceneLabel(scene: Pick<SceneSummary, 'title'>, index: number): string {
  return scene.title.trim() === '' ? `Scene ${index + 1}` : titleCase(scene.title);
}

/**
 * The list with one item moved up (delta -1) or down (+1). Returns the same
 * list when the move would fall off either end or the index is not in it.
 */
export function moveItem<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const to = index + delta;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(to, 0, item!);
  return next;
}

export interface ScenePlace {
  chapter: ManuscriptChapter;
  chapterIndex: number;
  scene: SceneSummary;
  sceneIndex: number;
  /** The scene before and after in reading order, across chapters. */
  previous: SceneSummary | null;
  next: SceneSummary | null;
  /** Words in every scene before this one. */
  wordsBefore: number;
}

/** Every scene in reading order, chapter by chapter. */
export function scenesInOrder(chapters: ManuscriptChapter[]): SceneSummary[] {
  return chapters.flatMap((chapter) => chapter.scenes);
}

/** Where a scene sits in the book, or null when it is not in the manuscript. */
export function locateScene(chapters: ManuscriptChapter[], sceneId: string): ScenePlace | null {
  const all = scenesInOrder(chapters);
  const at = all.findIndex((scene) => scene.id === sceneId);
  if (at < 0) return null;
  const scene = all[at]!;
  const chapterIndex = chapters.findIndex((chapter) => chapter.id === scene.chapterId);
  const chapter = chapters[chapterIndex]!;
  return {
    chapter,
    chapterIndex,
    scene,
    sceneIndex: chapter.scenes.findIndex((s) => s.id === sceneId),
    previous: all[at - 1] ?? null,
    next: all[at + 1] ?? null,
    wordsBefore: all.slice(0, at).reduce((sum, s) => sum + s.wordCount, 0),
  };
}

/**
 * The tree with one scene's summary replaced (after a save), and the
 * chapter's words re-summed. The tree is returned unchanged when the scene
 * is not in it.
 */
export function withScene(chapters: ManuscriptChapter[], saved: SceneSummary): ManuscriptChapter[] {
  return chapters.map((chapter) => {
    if (chapter.id !== saved.chapterId || !chapter.scenes.some((s) => s.id === saved.id)) return chapter;
    const scenes = chapter.scenes.map((s) => (s.id === saved.id ? stripBody(saved) : s));
    return { ...chapter, scenes, wordCount: scenes.reduce((sum, s) => sum + s.wordCount, 0) };
  });
}

/** A scene without its prose, for the tree. */
export function stripBody(scene: SceneSummary & { body?: string }): SceneSummary {
  const { body, ...summary } = scene;
  void body;
  return summary;
}

export function isSceneStatus(value: string): value is SceneStatus {
  return (SCENE_STATUSES as readonly string[]).includes(value);
}

export function isTension(value: number): value is (typeof TENSIONS)[number] {
  return (TENSIONS as readonly number[]).includes(value);
}

/** The outline fields of a scene, as the form holds them (tension and POV as strings for a <select>). */
export interface SceneDetailsDraft {
  summary: string;
  goal: string;
  location: string;
  /** A character id, or '' for no one. */
  povCharacterId: string;
  /** '1' to '5', or '' for not yet said. */
  tension: string;
  /** A status, or '' for none yet. */
  status: string;
}

export function detailsOf(scene: SceneSummary): SceneDetailsDraft {
  return {
    summary: scene.summary,
    goal: scene.goal,
    location: scene.location,
    povCharacterId: scene.povCharacterId ?? '',
    tension: scene.tension === null ? '' : String(scene.tension),
    status: scene.status ?? '',
  };
}

/**
 * What changed between the scene as loaded and the form: only those fields
 * are sent. The location is trimmed first, as the server would. A tension
 * that is not 1 to 5 is left out. Returns an empty object when nothing
 * changed.
 */
export function diffSceneDetails(scene: SceneSummary, draft: SceneDetailsDraft): ScenePatch {
  const patch: ScenePatch = {};
  if (draft.summary !== scene.summary) patch.summary = draft.summary;
  if (draft.goal !== scene.goal) patch.goal = draft.goal;
  const location = draft.location.trim();
  if (location !== scene.location) patch.location = location;
  const pov = draft.povCharacterId === '' ? null : draft.povCharacterId;
  if (pov !== scene.povCharacterId) patch.povCharacterId = pov;
  const tension = draft.tension === '' ? null : Number(draft.tension);
  if (tension === null || isTension(tension)) {
    if (tension !== scene.tension) patch.tension = tension;
  }
  const status = draft.status === '' ? null : draft.status;
  if (status === null || isSceneStatus(status)) {
    if (status !== scene.status) patch.status = status;
  }
  return patch;
}
