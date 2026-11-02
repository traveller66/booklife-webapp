import { vi } from 'vitest';
import { BEAT_KEYS } from '../content/beats';
import { browserTimeZone, DEFAULT_DISPLAY_NAME, type Account } from '../lib/account';
import type { Family, InviteInfo, Member, PendingInvite } from '../lib/auth';
import {
  ACCEPTED_TYPES,
  ART_KINDS,
  titleFromFileName,
  type ArtKind,
  type Picture,
  type PictureDetail,
} from '../lib/art';
import type { StoryBeat } from '../lib/beats';
import type { Character, CharacterSummary } from '../lib/characters';
import { isExportTarget, type ExportBundle, type StoryBundle, type WorldBundle } from '../lib/export';
import type { Goals, WordsOnDay } from '../lib/goals';
import { cleanTag, type Note } from '../lib/notes';
import type { Chapter, ManuscriptChapter, ProseChapter, Scene, SceneSummary } from '../lib/manuscript';
import type { Relationship } from '../lib/relationships';
import type { Story } from '../lib/stories';
import type { Entry, EntrySummary } from '../lib/world-entries';
import type { StoryInWorld, World } from '../lib/worlds';
import { countWords } from '../lib/words';

/**
 * A stand-in for the backend, for the page tests: `fetch` is replaced with a
 * function that keeps stories, characters, relationships, chapters, scenes,
 * worlds and their entries, the writer's goals, notes and pictures, in memory and answers like the real routes do (same shapes, same
 * statuses, same refusals). Nothing here touches the network. `fail(...)`
 * makes every call fail in a chosen way.
 */

type Mode = 'ok' | 'unreachable' | 'html' | { status: number; body: unknown };

export interface FakeApi {
  stories: Story[];
  characters: Character[];
  relationships: Relationship[];
  chapters: Chapter[];
  scenes: Scene[];
  beats: StoryBeat[];
  worlds: World[];
  /** Entries with their write-ups; the list route leaves the write-ups out, as the real one does. */
  entries: Entry[];
  /** The one account, the seeded local writer unless a test renames it. */
  account: Account;
  /** The writer's goals as GET /api/goals answers them (the zone is the account's). */
  goals: Goals;
  /** Notes, newest edit first as the list answers them. */
  notes: Note[];
  /** Art Grab's pictures (the bytes are never fetched in jsdom). */
  pictures: Picture[];
  /** Whether the browser holds a live session: every route but sign-in's own answers 401 without one. */
  signedIn: boolean;
  /** Whether the workshop has been claimed. */
  ownerExists: boolean;
  /** The account's password, for the fake's sign-in. */
  password: string;
  /** Invite and reset codes that will work, and what each is for. */
  codes: Record<string, InviteInfo>;
  /** The owner's Family page: who can sign in, and the links waiting. */
  family: { members: Member[]; invites: PendingInvite[] };
  /** Every request made, oldest first. */
  calls: Array<{ method: string; url: string; body?: unknown }>;
  fail(mode: Mode): void;
  /** Makes only the calls to one address fail, the way `fail` makes them all. */
  failAt(path: string, mode: Mode): void;
  restore(): void;
}

/** An upload as the fake reads it: the file, and the form's text fields. */
interface UploadBody {
  file: File | null;
  fields: Record<string, string>;
}

function uploadOf(form: FormData): UploadBody {
  let file: File | null = null;
  const fields: Record<string, string> = {};
  for (const [name, value] of form.entries()) {
    if (typeof value === 'string') fields[name] = value;
    else if (name === 'file') file = value;
  }
  return { file, fields };
}

let counter = 0;
export const stamp = '2026-10-03T20:00:00.000Z';
const later = '2026-10-03T20:05:00.000Z';

function nextId(): string {
  counter += 1;
  return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
}

export function makeStory(overrides: Partial<Story> = {}): Story {
  const id = nextId();
  return {
    id,
    worldId: null,
    title: `Story ${counter}`,
    kind: 'novel',
    status: 'idea',
    synopsis: '',
    targetWords: null,
    chapterCount: 0,
    wordCount: 0,
    archivedAt: null,
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  };
}

/** A character in a story, or (null) a sketch. The story's title is filled in when the fake answers. */
export function makeCharacter(storyId: string | null, overrides: Partial<Character> = {}): Character {
  const id = nextId();
  return {
    id,
    storyId,
    storyTitle: null,
    name: `Character ${counter}`,
    role: 'supporting',
    traits: '',
    backstory: '',
    arc: '',
    notes: '',
    tagline: '',
    appearance: '',
    voice: '',
    wants: '',
    fears: '',
    wound: '',
    secret: '',
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  };
}

/** A tie between two characters already in the fake; the pair is stored in canonical order. */
export function makeRelationship(
  a: Character,
  b: Character,
  overrides: Partial<Relationship> = {},
): Relationship {
  const [first, second] = a.id < b.id ? [a, b] : [b, a];
  return {
    id: nextId(),
    storyId: a.storyId ?? '',
    characterA: { id: first.id, name: first.name },
    characterB: { id: second.id, name: second.name },
    kind: 'friend',
    note: '',
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  };
}

export function makeChapter(storyId: string, overrides: Partial<Chapter> = {}): Chapter {
  const id = nextId();
  return {
    id,
    storyId,
    position: 1,
    title: '',
    summary: '',
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  };
}

/** A scene in a chapter already in the fake; the word count follows the body unless given. */
export function makeScene(chapter: Chapter, overrides: Partial<Scene> = {}): Scene {
  const id = nextId();
  const body = overrides.body ?? '';
  return {
    id,
    storyId: chapter.storyId,
    chapterId: chapter.id,
    position: 1,
    title: '',
    summary: '',
    goal: '',
    location: '',
    povCharacterId: null,
    tension: null,
    status: null,
    wordCount: countWords(body),
    body,
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  };
}

export function makeNote(overrides: Partial<Note> = {}): Note {
  const id = nextId();
  return {
    id,
    storyId: null,
    storyTitle: null,
    title: '',
    body: `Note ${counter}`,
    source: '',
    tags: [],
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  };
}

export function makeWorld(overrides: Partial<World> = {}): World {
  const id = nextId();
  return {
    id,
    name: `World ${counter}`,
    description: '',
    rules: '',
    entryCount: 0,
    storyCount: 0,
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  };
}

export function makeEntry(worldId: string, overrides: Partial<Entry> = {}): Entry {
  const id = nextId();
  return {
    id,
    worldId,
    parentId: null,
    artAssetId: null,
    kind: 'location',
    name: `Entry ${counter}`,
    summary: '',
    body: '',
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  };
}

export function makePicture(overrides: Partial<Picture> = {}): Picture {
  const id = nextId();
  return {
    id,
    storyId: null,
    storyTitle: null,
    characterId: null,
    characterName: null,
    kind: 'other',
    title: `Picture ${counter}`,
    altText: '',
    mimeType: 'image/webp',
    width: 800,
    height: 600,
    byteSize: 54_321,
    pagePosition: null,
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  };
}

/**
 * Goals as the server would answer on 7 October 2026 (a Wednesday): no
 * targets, nothing written, unless the test says otherwise. `words` puts
 * words on days counted back from today (0 is today).
 */
export function makeGoals(overrides: Partial<Goals> = {}, words: Record<number, number> = {}): Goals {
  const today = overrides.today ?? '2026-10-07';
  const days: WordsOnDay[] = Array.from({ length: 30 }, (_, i) => {
    const back = 29 - i;
    const [y, m, d] = today.split('-').map(Number);
    const day = new Date(Date.UTC(y!, m! - 1, d! - back)).toISOString().slice(0, 10);
    return { day, words: words[back] ?? 0 };
  });
  const weekStart = '2026-10-05';
  return {
    today,
    timeZone: 'UTC',
    dailyTarget: null,
    weeklyTarget: null,
    todayWords: days[29]!.words,
    weekStart,
    weekWords: days.filter((d) => d.day >= weekStart).reduce((sum, d) => sum + d.words, 0),
    streak: 0,
    days,
    ...overrides,
  };
}

export interface FakeData {
  stories?: Story[];
  characters?: Character[];
  relationships?: Relationship[];
  chapters?: Chapter[];
  scenes?: Scene[];
  beats?: StoryBeat[];
  worlds?: World[];
  entries?: Entry[];
  goals?: Goals;
  notes?: Note[];
  pictures?: Picture[];
}

export function fakeApi(
  initialStories: Story[] | FakeData = [],
  initialCharacters: Character[] = [],
  initialRelationships: Relationship[] = [],
): FakeApi {
  const data: FakeData = Array.isArray(initialStories)
    ? { stories: initialStories, characters: initialCharacters, relationships: initialRelationships }
    : initialStories;
  const state: FakeApi = {
    stories: [...(data.stories ?? [])],
    characters: [...(data.characters ?? [])],
    relationships: [...(data.relationships ?? [])],
    chapters: [...(data.chapters ?? [])],
    scenes: [...(data.scenes ?? [])],
    beats: [...(data.beats ?? [])],
    worlds: [...(data.worlds ?? [])],
    entries: [...(data.entries ?? [])],
    account: {
      id: '00000000-0000-4000-8000-000000000001',
      displayName: DEFAULT_DISPLAY_NAME,
      // The browser's own zone, so a page test makes no PATCH unless it changes this.
      timeZone: browserTimeZone() ?? 'UTC',
      email: 'writer@example.com',
      isOwner: true,
      createdAt: stamp,
      updatedAt: stamp,
    },
    goals: data.goals ?? makeGoals(),
    notes: [...(data.notes ?? [])],
    pictures: [...(data.pictures ?? [])],
    signedIn: true,
    ownerExists: true,
    password: 'a long family password',
    codes: {},
    family: { members: [], invites: [] },
    calls: [],
    fail(mode) {
      failure = mode;
    },
    failAt(path, mode) {
      failures.set(path, mode);
    },
    restore() {
      vi.unstubAllGlobals();
    },
  };
  let failure: Mode = 'ok';
  const failures = new Map<string, Mode>();

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const problem = (status: number, error: string, issues: unknown[] = []) => json({ error, issues }, status);
  const nothingToChange = () =>
    problem(400, 'That change cannot be saved as it is.', [{ path: '', message: 'Nothing to change.' }]);
  const byName = (a: Character, b: Character) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  const byPosition = (a: { position: number; id: string }, b: { position: number; id: string }) =>
    a.position - b.position || a.id.localeCompare(b.id);

  /** A story as the server returns it: with its chapter and word counts, as the real queries count them. */
  const withCounts = (story: Story): Story => ({
    ...story,
    chapterCount: state.chapters.filter((c) => c.storyId === story.id).length,
    wordCount: state.scenes.filter((s) => s.storyId === story.id).reduce((sum, s) => sum + s.wordCount, 0),
  });
  const summaryOf = (scene: Scene): SceneSummary => {
    const { body, ...summary } = scene;
    void body;
    return summary;
  };
  const scenesOf = (chapterId: string): SceneSummary[] =>
    state.scenes
      .filter((s) => s.chapterId === chapterId)
      .sort(byPosition)
      .map(summaryOf);
  const manuscriptOf = (storyId: string): ManuscriptChapter[] =>
    state.chapters
      .filter((c) => c.storyId === storyId)
      .sort(byPosition)
      .map((chapter) => {
        const scenes = scenesOf(chapter.id);
        return { ...chapter, scenes, wordCount: scenes.reduce((sum, s) => sum + s.wordCount, 0) };
      });
  const nextPosition = (rows: Array<{ position: number }>) => Math.max(0, ...rows.map((r) => r.position)) + 1;
  /** True when `order` names every id in `rows` exactly once. */
  const sameSet = (order: unknown, rows: Array<{ id: string }>) =>
    Array.isArray(order) &&
    order.length === rows.length &&
    new Set(order).size === order.length &&
    rows.every((row) => order.includes(row.id));

  const handleStories = (method: string, id: string | undefined, query: URLSearchParams, body: unknown) => {
    if (!id && method === 'GET') {
      const archived = query.get('archived') === 'true';
      return json({
        stories: state.stories.filter((s) => (s.archivedAt !== null) === archived).map(withCounts),
      });
    }
    if (!id && method === 'POST') {
      const input = body as Partial<Story>;
      const title = typeof input.title === 'string' ? input.title.trim() : '';
      if (!title)
        return problem(400, 'That story cannot be saved as it is.', [
          { path: 'title', message: 'A story needs a title.' },
        ]);
      const story = makeStory({ title, kind: input.kind ?? 'novel' });
      state.stories.unshift(story);
      return json({ story }, 201);
    }
    const story = id ? state.stories.find((s) => s.id === id) : undefined;
    if (!story) return problem(404, 'No such story.');
    if (method === 'GET') return json({ story: withCounts(story) });
    if (method === 'PATCH') {
      const patch = body as Partial<Story> & { archived?: boolean };
      if (Object.keys(patch).length === 0) return nothingToChange();
      if (patch.title !== undefined && patch.title.trim() === '')
        return problem(400, 'That change cannot be saved as it is.', [
          { path: 'title', message: 'A story needs a title.' },
        ]);
      if (patch.targetWords !== undefined && patch.targetWords !== null && !(patch.targetWords >= 1))
        return problem(400, 'That change cannot be saved as it is.', [
          { path: 'targetWords', message: 'A target is at least one word.' },
        ]);
      if (patch.worldId && !state.worlds.some((w) => w.id === patch.worldId))
        return problem(400, 'That world does not exist.', [
          { path: 'worldId', message: 'That world does not exist.' },
        ]);
      const { archived, ...fields } = patch;
      Object.assign(story, fields, { updatedAt: later });
      if (archived === true) story.archivedAt ??= later;
      if (archived === false) story.archivedAt = null;
      return json({ story: withCounts(story) });
    }
    if (method === 'DELETE') {
      const cast = query.get('characters') ?? 'keep';
      if (cast !== 'keep' && cast !== 'delete')
        return problem(400, 'That is not a way to delete a story.', [
          { path: 'characters', message: 'Invalid option' },
        ]);
      state.stories = state.stories.filter((s) => s.id !== id);
      // V13: the cast stays, as sketches, unless the writer chose to delete them too.
      state.characters =
        cast === 'delete'
          ? state.characters.filter((c) => c.storyId !== id)
          : state.characters.map((c) => (c.storyId === id ? { ...c, storyId: null, storyTitle: null } : c));
      state.relationships = state.relationships.filter((r) => r.storyId !== id);
      state.chapters = state.chapters.filter((c) => c.storyId !== id);
      state.scenes = state.scenes.filter((s) => s.storyId !== id);
      state.beats = state.beats.filter((b) => b.storyId !== id);
      return new Response(null, { status: 204 });
    }
    return problem(405, 'Method not allowed.');
  };

  /** The story's title joined in, as the real reads do (V12: null for a sketch). */
  const withStory = (character: Character): Character => ({
    ...character,
    storyTitle: state.stories.find((s) => s.id === character.storyId)?.title ?? null,
  });
  const summaryOfCharacter = (character: Character): CharacterSummary => {
    const story = state.stories.find((s) => s.id === character.storyId);
    return {
      id: character.id,
      storyId: story?.id ?? null,
      storyTitle: story?.title ?? null,
      storyArchived: story?.archivedAt != null,
      name: character.name,
      role: character.role,
      tagline: character.tagline,
      createdAt: character.createdAt,
      updatedAt: character.updatedAt,
    };
  };
  const noSuchStory = () =>
    problem(400, 'That story is not on your shelf.', [
      { path: 'storyId', message: 'That story is not on your shelf.' },
    ]);
  /** What still holds a character in their story (V12: the keys refuse the move), or null when free. */
  const heldBy = (id: string): string | null => {
    if (state.scenes.some((s) => s.povCharacterId === id))
      return 'A scene is told from their point of view. Change that scene first.';
    if (state.relationships.some((r) => r.characterA.id === id || r.characterB.id === id))
      return 'They are tied to someone in the cast. Remove the tie first.';
    if (state.pictures.some((p) => p.characterId === id))
      return 'A picture shows them. Move the picture, or untie it from them, first.';
    return null;
  };

  const handleCast = (method: string, storyId: string, body: unknown) => {
    const story = state.stories.find((s) => s.id === storyId);
    if (!story) return problem(404, 'No such story.');
    if (method === 'GET')
      return json({
        characters: state.characters
          .filter((c) => c.storyId === storyId)
          .sort(byName)
          .map(withStory),
      });
    if (method === 'POST') {
      const input = body as Partial<Character>;
      const name = typeof input.name === 'string' ? input.name.trim() : '';
      if (!name)
        return problem(400, 'That character cannot be saved as it is.', [
          { path: 'name', message: 'A character needs a name.' },
        ]);
      const character = makeCharacter(storyId, { name, role: input.role ?? 'supporting' });
      state.characters.push(character);
      return json({ character: withStory(character) }, 201);
    }
    return problem(405, 'Method not allowed.');
  };

  /** GET /api/characters: everyone, by name; POST: a sketch, or someone in the story named. */
  const handleCharacters = (method: string, body: unknown) => {
    if (method === 'GET')
      return json({ characters: [...state.characters].sort(byName).map(summaryOfCharacter) });
    if (method === 'POST') {
      const input = body as Partial<Character>;
      const name = typeof input.name === 'string' ? input.name.trim() : '';
      if (!name)
        return problem(400, 'That character cannot be saved as it is.', [
          { path: 'name', message: 'A character needs a name.' },
        ]);
      const storyId = input.storyId ?? null;
      if (storyId !== null && !state.stories.some((s) => s.id === storyId)) return noSuchStory();
      const character = makeCharacter(storyId, {
        name,
        role: input.role ?? 'supporting',
        tagline: input.tagline?.trim() ?? '',
        createdAt: later,
        updatedAt: later,
      });
      state.characters.push(character);
      return json({ character: withStory(character) }, 201);
    }
    return problem(405, 'Method not allowed.');
  };

  const handleCharacter = (method: string, id: string, body: unknown) => {
    const character = state.characters.find((c) => c.id === id);
    if (!character) return problem(404, 'No such character.');
    if (method === 'GET') return json({ character: withStory(character) });
    if (method === 'PATCH') {
      const patch = body as Partial<Character>;
      if (Object.keys(patch).length === 0) return nothingToChange();
      if (patch.name !== undefined && patch.name.trim() === '')
        return problem(400, 'That change cannot be saved as it is.', [
          { path: 'name', message: 'A character needs a name.' },
        ]);
      if (patch.storyId !== undefined && patch.storyId !== character.storyId) {
        if (patch.storyId !== null && !state.stories.some((s) => s.id === patch.storyId))
          return noSuchStory();
        const held = heldBy(character.id);
        if (held)
          return problem(400, 'They are still part of their story.', [{ path: 'storyId', message: held }]);
      }
      Object.assign(character, patch, { updatedAt: later });
      if (patch.tagline !== undefined) character.tagline = patch.tagline.trim();
      return json({ character: withStory(character) });
    }
    if (method === 'DELETE') {
      state.characters = state.characters.filter((c) => c.id !== id);
      state.relationships = state.relationships.filter(
        (r) => r.characterA.id !== id && r.characterB.id !== id,
      );
      for (const scene of state.scenes) if (scene.povCharacterId === id) scene.povCharacterId = null;
      return new Response(null, { status: 204 });
    }
    return problem(405, 'Method not allowed.');
  };

  /** Names kept fresh: a character renamed since the tie was made shows the new name, as the real join does. */
  const withNames = (r: Relationship): Relationship => ({
    ...r,
    characterA: {
      ...r.characterA,
      name: state.characters.find((c) => c.id === r.characterA.id)?.name ?? r.characterA.name,
    },
    characterB: {
      ...r.characterB,
      name: state.characters.find((c) => c.id === r.characterB.id)?.name ?? r.characterB.name,
    },
  });
  const byFirstName = (a: Relationship, b: Relationship) =>
    a.characterA.name.localeCompare(b.characterA.name) ||
    a.characterB.name.localeCompare(b.characterB.name) ||
    a.id.localeCompare(b.id);

  const handleTies = (method: string, storyId: string, body: unknown) => {
    const story = state.stories.find((s) => s.id === storyId);
    if (!story) return problem(404, 'No such story.');
    if (method === 'GET')
      return json({
        relationships: state.relationships
          .filter((r) => r.storyId === storyId)
          .map(withNames)
          .sort(byFirstName),
      });
    if (method === 'POST') {
      const input = body as {
        characterA?: string;
        characterB?: string;
        kind?: Relationship['kind'];
        note?: string;
      };
      if (input.characterA === input.characterB)
        return problem(400, 'That relationship cannot be saved as it is.', [
          { path: 'characterB', message: 'A character cannot be related to themselves.' },
        ]);
      const a = state.characters.find((c) => c.id === input.characterA && c.storyId === storyId);
      const b = state.characters.find((c) => c.id === input.characterB && c.storyId === storyId);
      if (!a || !b)
        return problem(400, 'Both characters must be in this story.', [
          { path: a ? 'characterB' : 'characterA', message: 'That character is not in this story.' },
        ]);
      const [first, second] = a.id < b.id ? [a, b] : [b, a];
      if (state.relationships.some((r) => r.characterA.id === first.id && r.characterB.id === second.id))
        return problem(400, 'Those two are already linked.', [
          { path: 'characterB', message: 'Those two are already linked.' },
        ]);
      const relationship = makeRelationship(a, b, { kind: input.kind ?? 'other', note: input.note ?? '' });
      state.relationships.push(relationship);
      return json({ relationship }, 201);
    }
    return problem(405, 'Method not allowed.');
  };

  const handleTie = (method: string, id: string, body: unknown) => {
    const relationship = state.relationships.find((r) => r.id === id);
    if (!relationship) return problem(404, 'No such relationship.');
    if (method === 'GET') return json({ relationship: withNames(relationship) });
    if (method === 'PATCH') {
      const patch = body as Partial<Relationship>;
      if (Object.keys(patch).length === 0) return nothingToChange();
      Object.assign(relationship, patch, { updatedAt: later });
      return json({ relationship: withNames(relationship) });
    }
    if (method === 'DELETE') {
      state.relationships = state.relationships.filter((r) => r.id !== id);
      return new Response(null, { status: 204 });
    }
    return problem(405, 'Method not allowed.');
  };

  /* ---- the manuscript (14a) */

  const handleManuscript = (method: string, storyId: string) => {
    if (!state.stories.some((s) => s.id === storyId)) return problem(404, 'No such story.');
    if (method === 'GET') return json({ chapters: manuscriptOf(storyId) });
    return problem(405, 'Method not allowed.');
  };

  const handleProse = (method: string, storyId: string) => {
    if (!state.stories.some((s) => s.id === storyId)) return problem(404, 'No such story.');
    if (method !== 'GET') return problem(405, 'Method not allowed.');
    const chapters: ProseChapter[] = state.chapters
      .filter((c) => c.storyId === storyId)
      .sort(byPosition)
      .map(({ id, position, title }) => ({
        id,
        position,
        title,
        scenes: state.scenes
          .filter((s) => s.chapterId === id)
          .sort(byPosition)
          .map((s) => ({ id: s.id, position: s.position, title: s.title, body: s.body })),
      }));
    return json({ chapters });
  };

  const handleChapters = (method: string, storyId: string, body: unknown) => {
    if (!state.stories.some((s) => s.id === storyId)) return problem(404, 'No such story.');
    if (method === 'POST') {
      const input = body as Partial<Chapter>;
      const title = typeof input.title === 'string' ? input.title.trim() : '';
      if (title.length > 200)
        return problem(400, 'That chapter cannot be saved as it is.', [
          { path: 'title', message: 'A title is at most 200 characters.' },
        ]);
      const chapter = makeChapter(storyId, {
        title,
        summary: input.summary ?? '',
        position: nextPosition(state.chapters.filter((c) => c.storyId === storyId)),
      });
      state.chapters.push(chapter);
      return json({ chapter }, 201);
    }
    return problem(405, 'Method not allowed.');
  };

  const handleChapterOrder = (method: string, storyId: string, body: unknown) => {
    if (!state.stories.some((s) => s.id === storyId)) return problem(404, 'No such story.');
    if (method !== 'PUT') return problem(405, 'Method not allowed.');
    const order = (body as { order?: unknown }).order;
    const rows = state.chapters.filter((c) => c.storyId === storyId);
    if (!sameSet(order, rows))
      return problem(400, 'The order must name every chapter of this story exactly once.', [
        { path: 'order', message: 'The order must name every chapter of this story exactly once.' },
      ]);
    for (const chapter of rows) chapter.position = (order as string[]).indexOf(chapter.id) + 1;
    return json({ chapters: manuscriptOf(storyId) });
  };

  const handleChapter = (method: string, id: string, body: unknown) => {
    const chapter = state.chapters.find((c) => c.id === id);
    if (!chapter) return problem(404, 'No such chapter.');
    if (method === 'GET') return json({ chapter });
    if (method === 'PATCH') {
      const patch = body as Partial<Chapter>;
      if (Object.keys(patch).length === 0) return nothingToChange();
      Object.assign(chapter, patch, { title: (patch.title ?? chapter.title).trim(), updatedAt: later });
      return json({ chapter });
    }
    if (method === 'DELETE') {
      state.chapters = state.chapters.filter((c) => c.id !== id);
      state.scenes = state.scenes.filter((s) => s.chapterId !== id);
      return new Response(null, { status: 204 });
    }
    return problem(405, 'Method not allowed.');
  };

  const handleScenes = (method: string, chapterId: string, body: unknown) => {
    const chapter = state.chapters.find((c) => c.id === chapterId);
    if (!chapter) return problem(404, 'No such chapter.');
    if (method === 'POST') {
      const input = body as Partial<Scene>;
      if (
        input.povCharacterId &&
        !state.characters.some((c) => c.id === input.povCharacterId && c.storyId === chapter.storyId)
      )
        return problem(400, 'That character is not in this story.', [
          { path: 'povCharacterId', message: 'That character is not in this story.' },
        ]);
      const scene = makeScene(chapter, {
        ...input,
        title: (input.title ?? '').trim(),
        position: nextPosition(state.scenes.filter((s) => s.chapterId === chapterId)),
      });
      state.scenes.push(scene);
      return json({ scene }, 201);
    }
    return problem(405, 'Method not allowed.');
  };

  const handleSceneOrder = (method: string, chapterId: string, body: unknown) => {
    if (!state.chapters.some((c) => c.id === chapterId)) return problem(404, 'No such chapter.');
    if (method !== 'PUT') return problem(405, 'Method not allowed.');
    const order = (body as { order?: unknown }).order;
    const rows = state.scenes.filter((s) => s.chapterId === chapterId);
    if (!sameSet(order, rows))
      return problem(400, 'The order must name every scene of this chapter exactly once.', [
        { path: 'order', message: 'The order must name every scene of this chapter exactly once.' },
      ]);
    for (const scene of rows) scene.position = (order as string[]).indexOf(scene.id) + 1;
    return json({ scenes: scenesOf(chapterId) });
  };

  const handleScene = (method: string, id: string, body: unknown) => {
    const scene = state.scenes.find((s) => s.id === id);
    if (!scene) return problem(404, 'No such scene.');
    if (method === 'GET') return json({ scene });
    if (method === 'PATCH') {
      const patch = body as Partial<Scene>;
      if (Object.keys(patch).length === 0) return nothingToChange();
      if (
        patch.povCharacterId &&
        !state.characters.some((c) => c.id === patch.povCharacterId && c.storyId === scene.storyId)
      )
        return problem(400, 'That character is not in this story.', [
          { path: 'povCharacterId', message: 'That character is not in this story.' },
        ]);
      const { chapterId, ...fields } = patch;
      if (chapterId !== undefined && chapterId !== scene.chapterId) {
        const target = state.chapters.find((c) => c.id === chapterId && c.storyId === scene.storyId);
        if (!target)
          return problem(400, 'That chapter is not in this story.', [
            { path: 'chapterId', message: 'That chapter is not in this story.' },
          ]);
        scene.chapterId = chapterId;
        scene.position = nextPosition(state.scenes.filter((s) => s.chapterId === chapterId && s.id !== id));
      }
      Object.assign(scene, fields, { updatedAt: later });
      if (fields.title !== undefined) scene.title = fields.title.trim();
      scene.wordCount = countWords(scene.body);
      return json({ scene });
    }
    if (method === 'DELETE') {
      state.scenes = state.scenes.filter((s) => s.id !== id);
      for (const beat of state.beats) if (beat.sceneId === id) beat.sceneId = null;
      return new Response(null, { status: 204 });
    }
    return problem(405, 'Method not allowed.');
  };

  /* ---- the beat sheet (14c) */

  const handleSheet = (method: string, storyId: string) => {
    if (!state.stories.some((s) => s.id === storyId)) return problem(404, 'No such story.');
    if (method === 'GET')
      return json({
        beats: state.beats
          .filter((b) => b.storyId === storyId)
          .sort((a, b) => a.beat.localeCompare(b.beat) || a.id.localeCompare(b.id)),
      });
    return problem(405, 'Method not allowed.');
  };

  const handleBeat = (method: string, storyId: string, key: string, body: unknown) => {
    if (!state.stories.some((s) => s.id === storyId)) return problem(404, 'No such story.');
    if (!(BEAT_KEYS as string[]).includes(key)) return problem(404, 'No such beat.');
    const beat = key as StoryBeat['beat'];
    const existing = state.beats.find((b) => b.storyId === storyId && b.beat === beat);
    if (method === 'PUT') {
      const input = body as { note?: string; sceneId?: string | null };
      if (Object.keys(input).length === 0)
        return problem(400, 'That beat cannot be saved as it is.', [
          { path: '', message: 'Nothing to save.' },
        ]);
      if (input.sceneId && !state.scenes.some((s) => s.id === input.sceneId && s.storyId === storyId))
        return problem(400, 'That scene is not in this story.', [
          { path: 'sceneId', message: 'That scene is not in this story.' },
        ]);
      if (existing) {
        if (input.note !== undefined) existing.note = input.note;
        if (input.sceneId !== undefined) existing.sceneId = input.sceneId;
        existing.updatedAt = later;
        return json({ beat: existing });
      }
      const row: StoryBeat = {
        id: nextId(),
        storyId,
        beat,
        note: input.note ?? '',
        sceneId: input.sceneId ?? null,
        createdAt: stamp,
        updatedAt: stamp,
      };
      state.beats.push(row);
      return json({ beat: row });
    }
    if (method === 'DELETE') {
      if (!existing) return problem(404, 'No such beat.');
      state.beats = state.beats.filter((b) => b !== existing);
      return new Response(null, { status: 204 });
    }
    return problem(405, 'Method not allowed.');
  };

  /* ---- worlds and what is inside them (15) */

  const worldWithCounts = (world: World): World => ({
    ...world,
    entryCount: state.entries.filter((e) => e.worldId === world.id).length,
    storyCount: state.stories.filter((s) => s.worldId === world.id).length,
  });
  const storiesIn = (worldId: string): StoryInWorld[] =>
    state.stories
      .filter((s) => s.worldId === worldId)
      .sort((a, b) => Number(a.archivedAt !== null) - Number(b.archivedAt !== null))
      .map((s) => ({ id: s.id, title: s.title, status: s.status, archived: s.archivedAt !== null }));
  const entrySummary = (entry: Entry): EntrySummary => {
    const { body, ...summary } = entry;
    void body;
    return summary;
  };
  const byEntryName = (a: Entry, b: Entry) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  const noName = (what: string, message: string) =>
    problem(400, `That ${what} cannot be saved as it is.`, [{ path: 'name', message }]);
  /** The database's two rules for a parent (V6), as the real routes report them. */
  const parentRefusal = (entryId: string | null, worldId: string, parentId: string | null) => {
    if (parentId === null) return null;
    if (!state.entries.some((e) => e.id === parentId && e.worldId === worldId))
      return problem(400, 'That entry is not in this world.', [
        { path: 'parentId', message: 'That entry is not in this world.' },
      ]);
    for (
      let at: string | null = parentId;
      at !== null;
      at = state.entries.find((e) => e.id === at)?.parentId ?? null
    ) {
      if (at === entryId)
        return problem(400, 'An entry cannot sit inside itself, or inside anything it holds.', [
          { path: 'parentId', message: 'An entry cannot sit inside itself, or inside anything it holds.' },
        ]);
    }
    return null;
  };

  const handleWorlds = (method: string, id: string | undefined, body: unknown) => {
    if (!id && method === 'GET') return json({ worlds: state.worlds.map(worldWithCounts) });
    if (!id && method === 'POST') {
      const input = body as Partial<World>;
      const name = typeof input.name === 'string' ? input.name.trim() : '';
      if (!name) return noName('world', 'A world needs a name.');
      const world = makeWorld({ name, description: input.description ?? '', rules: input.rules ?? '' });
      state.worlds.unshift(world);
      return json({ world }, 201);
    }
    const world = id ? state.worlds.find((w) => w.id === id) : undefined;
    if (!world) return problem(404, 'No such world.');
    if (method === 'GET') return json({ world: worldWithCounts(world), stories: storiesIn(world.id) });
    if (method === 'PATCH') {
      const patch = body as Partial<World>;
      if (Object.keys(patch).length === 0) return nothingToChange();
      if (patch.name !== undefined && patch.name.trim() === '')
        return noName('change', 'A world needs a name.');
      Object.assign(world, patch, { updatedAt: later });
      if (patch.name !== undefined) world.name = patch.name.trim();
      return json({ world: worldWithCounts(world) });
    }
    if (method === 'DELETE') {
      state.worlds = state.worlds.filter((w) => w.id !== id);
      state.entries = state.entries.filter((e) => e.worldId !== id);
      for (const story of state.stories) if (story.worldId === id) story.worldId = null;
      return new Response(null, { status: 204 });
    }
    return problem(405, 'Method not allowed.');
  };

  const handleEntries = (method: string, worldId: string, body: unknown) => {
    if (!state.worlds.some((w) => w.id === worldId)) return problem(404, 'No such world.');
    if (method === 'GET')
      return json({
        entries: state.entries
          .filter((e) => e.worldId === worldId)
          .sort(byEntryName)
          .map(entrySummary),
      });
    if (method === 'POST') {
      const input = body as Partial<Entry>;
      const name = typeof input.name === 'string' ? input.name.trim() : '';
      if (!name) return noName('entry', 'An entry needs a name.');
      const parentId = input.parentId ?? null;
      const refused = parentRefusal(null, worldId, parentId);
      if (refused) return refused;
      const entry = makeEntry(worldId, {
        name,
        kind: input.kind ?? 'location',
        parentId,
        summary: input.summary ?? '',
        body: input.body ?? '',
      });
      state.entries.push(entry);
      return json({ entry }, 201);
    }
    return problem(405, 'Method not allowed.');
  };

  const handleEntry = (method: string, id: string, body: unknown) => {
    const entry = state.entries.find((e) => e.id === id);
    if (!entry) return problem(404, 'No such entry.');
    if (method === 'GET') return json({ entry });
    if (method === 'PATCH') {
      const patch = body as Partial<Entry>;
      if (Object.keys(patch).length === 0) return nothingToChange();
      if (patch.name !== undefined && patch.name.trim() === '')
        return noName('change', 'An entry needs a name.');
      if (patch.parentId !== undefined) {
        const refused = parentRefusal(entry.id, entry.worldId, patch.parentId);
        if (refused) return refused;
      }
      if (patch.artAssetId && !state.pictures.some((p) => p.id === patch.artAssetId))
        return problem(400, 'That picture is not in Art Grab.', [
          { path: 'artAssetId', message: 'That picture is not in Art Grab.' },
        ]);
      Object.assign(entry, patch, { updatedAt: later });
      if (patch.name !== undefined) entry.name = patch.name.trim();
      return json({ entry });
    }
    if (method === 'DELETE') {
      state.entries = state.entries.filter((e) => e.id !== id);
      for (const child of state.entries) if (child.parentId === id) child.parentId = null;
      return new Response(null, { status: 204 });
    }
    return problem(405, 'Method not allowed.');
  };

  /* ---- the account */

  const handleAccount = (method: string, body: unknown) => {
    if (method === 'GET') return json({ account: state.account });
    if (method === 'PATCH') {
      const input = body as { displayName?: unknown; timeZone?: unknown };
      if (Object.keys(input).length === 1 && 'timeZone' in input) {
        // The real route checks the shape, then Postgres checks the zone exists.
        const zone = input.timeZone;
        if (
          typeof zone !== 'string' ||
          !/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(zone) ||
          zone.startsWith('Nowhere/')
        )
          return problem(400, 'That time zone cannot be saved as it is.', [
            { path: 'timeZone', message: 'That is not a time zone this workshop knows.' },
          ]);
        state.account = { ...state.account, timeZone: zone, updatedAt: later };
        return json({ account: state.account });
      }
      const name = typeof input.displayName === 'string' ? input.displayName.trim() : '';
      if (Object.keys(input).length !== 1 || typeof input.displayName !== 'string' || name === '')
        return problem(400, 'That name cannot be saved as it is.', [
          { path: 'displayName', message: 'A name needs at least one letter.' },
        ]);
      if (name.length > 80)
        return problem(400, 'That name cannot be saved as it is.', [
          { path: 'displayName', message: 'A name is at most 80 characters.' },
        ]);
      state.account = { ...state.account, displayName: name, updatedAt: later };
      return json({ account: state.account });
    }
    return problem(405, 'Method not allowed.');
  };

  /* ---- goals */

  const handleGoals = (method: string, body: unknown) => {
    const answer = () => json({ goals: { ...state.goals, timeZone: state.account.timeZone } });
    if (method === 'GET') return answer();
    if (method === 'PATCH') {
      const input = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
      const keys = Object.keys(input);
      if (keys.length === 0 || keys.some((key) => key !== 'dailyTarget' && key !== 'weeklyTarget'))
        return nothingToChange();
      const limits = { dailyTarget: [100_000, 'daily'], weeklyTarget: [700_000, 'weekly'] } as const;
      const issues = keys.flatMap((key) => {
        const value = input[key];
        const [max, what] = limits[key as keyof typeof limits];
        if (value === null) return [];
        if (typeof value !== 'number' || !Number.isInteger(value))
          return [{ path: key, message: `A ${what} target is a whole number of words.` }];
        if (value < 1) return [{ path: key, message: `A ${what} target is at least one word.` }];
        if (value > max)
          return [
            { path: key, message: `A ${what} target is at most ${max.toLocaleString('en-US')} words.` },
          ];
        return [];
      });
      if (issues.length > 0) return problem(400, 'Those targets cannot be saved as they are.', issues);
      state.goals = { ...state.goals, ...(input as Partial<Goals>) };
      return answer();
    }
    return problem(405, 'Method not allowed.');
  };

  /* ---- notes */

  const NOTE_KEYS = ['title', 'body', 'source', 'tags', 'storyId'];
  /** The real schema's checks, roughly: something written, clean tags, a story on the shelf. */
  const checkNote = (input: Record<string, unknown>, creating: boolean): Response | Partial<Note> => {
    const keys = Object.keys(input);
    if (keys.some((key) => !NOTE_KEYS.includes(key)) || (!creating && keys.length === 0))
      return nothingToChange();
    const out: Partial<Note> = {};
    for (const key of ['title', 'body', 'source'] as const) {
      if (key in input) {
        if (typeof input[key] !== 'string')
          return problem(400, 'That note cannot be saved as it is.', [
            { path: key, message: 'Text, please.' },
          ]);
        out[key] = input[key] as string;
      }
    }
    if ('tags' in input) {
      if (!Array.isArray(input.tags))
        return problem(400, 'That note cannot be saved as it is.', [
          { path: 'tags', message: 'Tags are a list of words.' },
        ]);
      out.tags = [...new Set((input.tags as string[]).map(cleanTag).filter((tag) => tag !== ''))];
      if (out.tags.length > 20)
        return problem(400, 'That note cannot be saved as it is.', [
          { path: 'tags', message: 'A note has at most 20 tags.' },
        ]);
    }
    if ('storyId' in input && input.storyId !== null) {
      const story = state.stories.find((s) => s.id === input.storyId);
      if (!story)
        return problem(400, 'That story is not on your shelf.', [
          { path: 'storyId', message: 'That story is not on your shelf.' },
        ]);
      out.storyId = story.id;
      out.storyTitle = story.title;
    } else if ('storyId' in input) {
      out.storyId = null;
      out.storyTitle = null;
    }
    return out;
  };
  const written = (note: Pick<Note, 'title' | 'body'>) => /\S/.test(note.title) || /\S/.test(note.body);
  const noteSummaryOf = ({ body, ...rest }: Note) => ({ ...rest, excerpt: body.slice(0, 280) });

  const handleNotes = (method: string, query: URLSearchParams, body: unknown) => {
    if (method === 'GET') {
      // Search, roughly: every word typed (lowercased, an s dropped) somewhere in the note.
      const words = (query.get('q') ?? '')
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => w.replace(/s$/, ''));
      const tag = cleanTag(query.get('tag') ?? '');
      const storyId = query.get('storyId');
      const notes = state.notes.filter((note) => {
        const text = `${note.title} ${note.body} ${note.source}`.toLowerCase();
        return (
          words.every((word) => text.includes(word)) &&
          (!tag || note.tags.includes(tag)) &&
          (!storyId || note.storyId === storyId)
        );
      });
      // As the real route: 200 at most, and a word when there were more.
      return json({ notes: notes.slice(0, 200).map(noteSummaryOf), more: notes.length > 200 });
    }
    if (method === 'POST') {
      const checked = checkNote((body ?? {}) as Record<string, unknown>, true);
      if (checked instanceof Response) return checked;
      const note = makeNote({ title: '', body: '', ...checked, updatedAt: later });
      if (!written(note))
        return problem(400, 'That note cannot be saved as it is.', [
          { path: 'body', message: 'A note needs a few words.' },
        ]);
      state.notes = [note, ...state.notes];
      return json({ note }, 201);
    }
    return problem(405, 'Method not allowed.');
  };

  const handleNote = (method: string, id: string, body: unknown) => {
    const note = state.notes.find((n) => n.id === id);
    if (!note) return problem(404, 'No such note.');
    if (method === 'GET') return json({ note });
    if (method === 'PATCH') {
      const checked = checkNote((body ?? {}) as Record<string, unknown>, false);
      if (checked instanceof Response) return checked;
      const changed = { ...note, ...checked, updatedAt: later };
      if (!written(changed))
        return problem(400, 'A note needs a few words.', [
          { path: 'body', message: 'A note needs a few words.' },
        ]);
      state.notes = [changed, ...state.notes.filter((n) => n.id !== id)];
      return json({ note: changed });
    }
    if (method === 'DELETE') {
      state.notes = state.notes.filter((n) => n.id !== id);
      return new Response(null, { status: 204 });
    }
    return problem(405, 'Method not allowed.');
  };

  const handleTags = () => {
    const counts = new Map<string, number>();
    for (const note of state.notes) for (const tag of note.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    const tags = [...counts].map(([tag, count]) => ({ tag, count }));
    tags.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
    return json({ tags });
  };

  /* ---- Art Grab */

  /** A page goes at the end of its book; anything else has no place (V9's trigger). */
  const placed = (picture: Picture): Picture => {
    if (picture.kind !== 'page' || picture.storyId === null) return { ...picture, pagePosition: null };
    const stays = state.pictures.find((p) => p.id === picture.id);
    if (stays && stays.kind === 'page' && stays.storyId === picture.storyId && stays.pagePosition !== null)
      return { ...picture, pagePosition: stays.pagePosition };
    const book = state.pictures.filter(
      (p) => p.storyId === picture.storyId && p.kind === 'page' && p.id !== picture.id,
    );
    return { ...picture, pagePosition: Math.max(0, ...book.map((p) => p.pagePosition ?? 0)) + 1 };
  };
  const detailOf = (picture: Picture): PictureDetail => ({
    ...picture,
    worldEntries: state.entries
      .filter((e) => e.artAssetId === picture.id)
      .map((e) => ({
        id: e.id,
        name: e.name,
        worldId: e.worldId,
        worldName: state.worlds.find((w) => w.id === e.worldId)?.name ?? '',
      })),
  });
  const artRefused = (path: string, message: string) => problem(400, message, [{ path, message }]);
  /** The story and character a picture is kept with, as V9's keys hold them; a Response when refused. */
  const tiesOf = (
    storyId: unknown,
    characterId: unknown,
  ): Response | Pick<Picture, 'storyId' | 'storyTitle' | 'characterId' | 'characterName'> => {
    const story = storyId ? state.stories.find((s) => s.id === storyId) : undefined;
    if (storyId && !story) return artRefused('storyId', 'That story is not on your shelf.');
    if (characterId && !story)
      return artRefused('characterId', 'A picture of a character belongs to that character’s story.');
    const character = characterId
      ? state.characters.find((c) => c.id === characterId && c.storyId === story?.id)
      : undefined;
    if (characterId && !character)
      return artRefused('characterId', 'That character is not in this picture’s story.');
    return {
      storyId: story?.id ?? null,
      storyTitle: story?.title ?? null,
      characterId: character?.id ?? null,
      characterName: character?.name ?? null,
    };
  };

  const handleArt = (method: string, query: URLSearchParams, body: unknown) => {
    if (method === 'GET') {
      const storyId = query.get('storyId');
      const characterId = query.get('characterId');
      const kind = query.get('kind');
      const pictures = state.pictures
        .filter(
          (p) =>
            (!storyId || p.storyId === storyId) &&
            (!characterId || p.characterId === characterId) &&
            (!kind || p.kind === kind),
        )
        .sort(
          (a, b) =>
            (storyId ? (a.pagePosition ?? Infinity) - (b.pagePosition ?? Infinity) : 0) ||
            b.createdAt.localeCompare(a.createdAt) ||
            a.id.localeCompare(b.id),
        );
      return json({ pictures: pictures.slice(0, 500), more: pictures.length > 500 });
    }
    if (method === 'POST') {
      const { file, fields } = body as UploadBody;
      const known = ['title', 'altText', 'kind', 'storyId', 'characterId'];
      if (Object.keys(fields).some((key) => !known.includes(key)))
        return problem(400, 'That picture cannot be saved as it is.', [
          { path: '', message: 'Unknown field.' },
        ]);
      if (fields.kind !== undefined && !(ART_KINDS as readonly string[]).includes(fields.kind))
        return artRefused('kind', 'That is not a kind of picture.');
      if (!file || file.size === 0) return artRefused('file', 'Choose a picture to upload.');
      if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type))
        return artRefused(
          'file',
          'That file is not a picture BookLife can keep. Use a PNG, JPEG, WebP or GIF.',
        );
      const ties = tiesOf(fields.storyId, fields.characterId);
      if (ties instanceof Response) return ties;
      const picture = placed(
        makePicture({
          ...ties,
          title: fields.title?.trim() || titleFromFileName(file.name),
          altText: fields.altText?.trim() ?? '',
          kind: (fields.kind as ArtKind | undefined) ?? 'other',
          byteSize: file.size,
          createdAt: later,
          updatedAt: later,
        }),
      );
      state.pictures = [picture, ...state.pictures];
      return json({ picture: detailOf(picture) }, 201);
    }
    return problem(405, 'Method not allowed.');
  };

  const handlePicture = (method: string, id: string, body: unknown) => {
    const picture = state.pictures.find((p) => p.id === id);
    if (!picture) return problem(404, 'No such picture.');
    if (method === 'GET') return json({ picture: detailOf(picture) });
    if (method === 'PATCH') {
      const patch = (body ?? {}) as Partial<Picture>;
      const known = ['title', 'altText', 'kind', 'storyId', 'characterId'];
      if (Object.keys(patch).length === 0 || Object.keys(patch).some((key) => !known.includes(key)))
        return nothingToChange();
      if (patch.title !== undefined && patch.title.trim() === '')
        return artRefused('title', 'A picture needs a title.');
      const storyId = patch.storyId !== undefined ? patch.storyId : picture.storyId;
      // Moving to another story lets go of the character, unless the patch names one.
      const characterId =
        patch.characterId !== undefined
          ? patch.characterId
          : patch.storyId !== undefined && patch.storyId !== picture.storyId
            ? null
            : picture.characterId;
      const ties = tiesOf(storyId, characterId);
      if (ties instanceof Response) return ties;
      const changed = placed({
        ...picture,
        ...ties,
        title: patch.title?.trim() ?? picture.title,
        altText: patch.altText?.trim() ?? picture.altText,
        kind: patch.kind ?? picture.kind,
        updatedAt: later,
      });
      state.pictures = state.pictures.map((p) => (p.id === id ? changed : p));
      return json({ picture: detailOf(changed) });
    }
    if (method === 'DELETE') {
      state.pictures = state.pictures.filter((p) => p.id !== id);
      for (const entry of state.entries) if (entry.artAssetId === id) entry.artAssetId = null;
      return new Response(null, { status: 204 });
    }
    return problem(405, 'Method not allowed.');
  };

  const handlePageOrder = (method: string, storyId: string, body: unknown) => {
    if (!state.stories.some((s) => s.id === storyId)) return problem(404, 'No such story.');
    const pages = state.pictures.filter((p) => p.storyId === storyId && p.kind === 'page');
    const order = (body as { order?: unknown }).order;
    if (method !== 'PUT') return problem(405, 'Method not allowed.');
    if (!sameSet(order, pages))
      return artRefused('order', 'The order must name every page of this story’s picture book exactly once.');
    const ids = order as string[];
    state.pictures = state.pictures.map((p) =>
      ids.includes(p.id) ? { ...p, pagePosition: ids.indexOf(p.id) + 1 } : p,
    );
    return json({
      pages: ids.map((pageId) => state.pictures.find((p) => p.id === pageId)!),
    });
  };

  /* ---- sign-in and the family */

  const SIGNED_OUT = 'Sign in to use the workshop.';
  const WRONG = 'That email and password do not match.';
  const spentLink = () =>
    problem(404, 'That link has been used, has run out, or was never sent. Ask for a new one.');
  const tooShort = (password: unknown) =>
    typeof password !== 'string' || password.length < 10
      ? problem(400, 'That cannot be used to join as it is.', [
          { path: 'password', message: 'A password needs at least 10 characters.' },
        ])
      : null;
  const signIn = (account: typeof state.account, status = 200) => {
    state.account = account;
    state.signedIn = true;
    return json({ account }, status);
  };

  const handleAuth = (method: string, path: string, body: unknown): Response => {
    const input = (body ?? {}) as Record<string, unknown>;
    if (path === '/api/auth/session' && method === 'GET')
      return json({ account: state.signedIn ? state.account : null, ownerExists: state.ownerExists });
    if (method !== 'POST') return problem(405, 'Method not allowed.');
    if (path === '/api/auth/login') {
      const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
      if (email !== state.account.email || input.password !== state.password)
        return problem(400, WRONG, [{ path: 'password', message: WRONG }]);
      return signIn(state.account);
    }
    if (path === '/api/auth/logout') {
      state.signedIn = false;
      return new Response(null, { status: 204 });
    }
    if (path === '/api/auth/invite') {
      const info = state.codes[String(input.code)];
      return info ? json({ invite: info }) : spentLink();
    }
    if (path === '/api/auth/register') {
      const weak = tooShort(input.password);
      if (weak) return weak;
      const email = String(input.email ?? '')
        .trim()
        .toLowerCase();
      const displayName = String(input.displayName ?? '').trim();
      if (input.code !== undefined) {
        const info = state.codes[String(input.code)];
        if (!info || info.purpose !== 'join') return spentLink();
        delete state.codes[String(input.code)];
        return signIn({ ...state.account, id: nextId(), displayName, email, isOwner: false }, 201);
      }
      if (state.ownerExists)
        return problem(400, 'This workshop already has an owner. Joining takes an invite from them.');
      state.ownerExists = true;
      return signIn({ ...state.account, displayName, email, isOwner: true }, 201);
    }
    if (path === '/api/auth/reset') {
      const info = state.codes[String(input.code)];
      if (!info || info.purpose !== 'reset') return spentLink();
      const weak = tooShort(input.password);
      if (weak) return weak;
      delete state.codes[String(input.code)];
      state.password = String(input.password);
      return signIn(state.account);
    }
    return problem(404, 'No such route.');
  };

  let codeCount = 0;
  const handleFamily = (method: string, path: string, body: unknown): Response => {
    if (!state.account.isOwner) return problem(403, 'Only the workshop’s owner looks after the family.');
    if (path === '/api/family' && method === 'GET') {
      const answer: Family = {
        members: state.family.members,
        invites: state.family.invites,
        storage: { usedBytes: 9_437_184, limitBytes: 536_870_912 },
      };
      return json(answer);
    }
    if (path === '/api/family/invites' && method === 'POST') {
      const input = (body ?? {}) as { purpose?: string; note?: string; accountId?: string };
      const forMember = state.family.members.find((m) => m.id === input.accountId);
      if (input.purpose === 'reset' && !forMember)
        return problem(404, 'There is no one in the family by that id.');
      codeCount += 1;
      const code = String(codeCount).padStart(43, 'c');
      const invite: PendingInvite = {
        id: nextId(),
        purpose: input.purpose === 'reset' ? 'reset' : 'join',
        note: input.purpose === 'reset' ? '' : (input.note ?? '').trim(),
        forAccountId: forMember?.id ?? null,
        forName: forMember?.displayName ?? null,
        expiresAt: '2026-10-12T20:00:00.000Z',
        createdAt: later,
      };
      state.family.invites = [invite, ...state.family.invites];
      state.codes[code] = {
        purpose: invite.purpose,
        fromName: state.account.displayName,
        forName: invite.forName,
        expiresAt: invite.expiresAt,
      };
      return json({ invite, code }, 201);
    }
    const one = /^\/api\/family\/invites\/([^/]+)$/.exec(path);
    if (one && method === 'DELETE') {
      const before = state.family.invites.length;
      state.family.invites = state.family.invites.filter((i) => i.id !== decodeURIComponent(one[1]!));
      return state.family.invites.length < before
        ? new Response(null, { status: 204 })
        : problem(404, 'No such link is waiting.');
    }
    return problem(405, 'Method not allowed.');
  };

  /** GET /api/export?target=…&id=…: one bundle, assembled as the real service assembles it. */
  const handleExport = (method: string, query: URLSearchParams): Response => {
    if (method !== 'GET') return problem(404, 'No such route.');
    const target = query.get('target') ?? '';
    const id = query.get('id') ?? undefined;
    const one = target === 'story' || target === 'character';
    if (!isExportTarget(target) || (one ? id === undefined : id !== undefined))
      return problem(400, 'That is not an export BookLife can make.', [
        { path: one ? 'id' : 'target', message: 'Not an export.' },
      ]);
    const byTitle = (a: Story, b: Story) =>
      Number(a.archivedAt !== null) - Number(b.archivedAt !== null) ||
      a.title.localeCompare(b.title) ||
      a.id.localeCompare(b.id);
    const withTitle = <T extends { storyId: string | null }>(item: T): T & { storyTitle: string | null } => ({
      ...item,
      storyTitle: state.stories.find((s) => s.id === item.storyId)?.title ?? null,
    });
    const bundleOf = (story: Story): StoryBundle => ({
      story: withCounts(story),
      chapters: state.chapters
        .filter((c) => c.storyId === story.id)
        .sort(byPosition)
        .map((chapter) => ({
          ...chapter,
          scenes: state.scenes.filter((s) => s.chapterId === chapter.id).sort(byPosition),
        })),
      characters: state.characters
        .filter((c) => c.storyId === story.id)
        .sort(byName)
        .map(withTitle),
      relationships: state.relationships.filter((r) => r.storyId === story.id),
      beats: state.beats.filter((b) => b.storyId === story.id),
      notes: state.notes.filter((n) => n.storyId === story.id).map(withTitle),
      pictures: state.pictures.filter((p) => p.storyId === story.id),
    });
    const worldBundle = (world: World): WorldBundle => ({
      world,
      entries: state.entries.filter((e) => e.worldId === world.id),
    });
    const nothing: ExportBundle = {
      target,
      stories: [],
      characters: [],
      relationships: [],
      pictures: [],
      worlds: [],
      // Every export carries the notes tied to no story, so no jot is ever left behind.
      notes: state.notes.filter((n) => n.storyId === null),
      goals: null,
    };
    switch (target) {
      case 'story': {
        const story = state.stories.find((s) => s.id === id);
        if (!story) return problem(404, 'No such story.');
        const worlds = state.worlds.filter((w) => w.id === story.worldId).map(worldBundle);
        return json({ bundle: { ...nothing, stories: [bundleOf(story)], worlds } });
      }
      case 'stories': {
        const stories = [...state.stories].sort(byTitle);
        const placed = new Set(stories.map((s) => s.worldId));
        const worlds = state.worlds.filter((w) => placed.has(w.id)).map(worldBundle);
        return json({ bundle: { ...nothing, stories: stories.map(bundleOf), worlds } });
      }
      case 'character': {
        const character = state.characters.find((c) => c.id === id);
        if (!character) return problem(404, 'No such character.');
        const involves = (r: Relationship) =>
          r.characterA.id === character.id || r.characterB.id === character.id;
        return json({
          bundle: {
            ...nothing,
            characters: [withTitle(character)],
            relationships: state.relationships.filter((r) => r.storyId === character.storyId && involves(r)),
            pictures: state.pictures.filter((p) => p.characterId === character.id),
          },
        });
      }
      case 'characters':
        return json({
          bundle: {
            ...nothing,
            characters: [...state.characters].sort(byName).map(withTitle),
            relationships: [...state.relationships],
            pictures: state.pictures.filter((p) => p.characterId !== null),
          },
        });
      case 'everything': {
        const stories = [...state.stories].sort(byTitle);
        const { timeZone, dailyTarget, weeklyTarget, days } = state.goals;
        return json({
          bundle: {
            target,
            stories: stories.map(bundleOf),
            characters: state.characters.filter((c) => c.storyId === null).sort(byName),
            relationships: [],
            pictures: state.pictures.filter((p) => p.storyId === null),
            worlds: state.worlds.map(worldBundle),
            notes: state.notes.filter((n) => n.storyId === null),
            goals: { timeZone, dailyTarget, weeklyTarget, days },
          },
        });
      }
    }
  };

  const handle = async (method: string, url: string, body: unknown): Promise<Response> => {
    const parsed = new URL(url, 'http://test.local');
    const path = parsed.pathname;
    const mode = failures.get(path) ?? failure;
    if (mode === 'unreachable') throw new TypeError('Failed to fetch');
    if (mode === 'html')
      return new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (typeof mode === 'object') return json(mode.body, mode.status);

    if (path.startsWith('/api/auth/')) return handleAuth(method, path, body);
    if (!state.signedIn) return problem(401, SIGNED_OUT);
    if (path === '/api/family' || path.startsWith('/api/family/')) return handleFamily(method, path, body);
    if (path === '/api/account') return handleAccount(method, body);
    if (path === '/api/goals') return handleGoals(method, body);
    if (path === '/api/notes/tags') return handleTags();
    if (path === '/api/notes') return handleNotes(method, parsed.searchParams, body);
    if (path === '/api/art') return handleArt(method, parsed.searchParams, body);
    if (path === '/api/characters') return handleCharacters(method, body);
    if (path === '/api/export') return handleExport(method, parsed.searchParams);
    const id = (match: RegExpExecArray) => decodeURIComponent(match[1]!);
    let m: RegExpExecArray | null;
    if ((m = /^\/api\/notes\/([^/]+)$/.exec(path))) return handleNote(method, id(m), body);
    if ((m = /^\/api\/art\/([^/]+)$/.exec(path))) return handlePicture(method, id(m), body);
    if ((m = /^\/api\/stories\/([^/]+)\/pages\/order$/.exec(path)))
      return handlePageOrder(method, id(m), body);
    if ((m = /^\/api\/stories\/([^/]+)\/characters$/.exec(path))) return handleCast(method, id(m), body);
    if ((m = /^\/api\/stories\/([^/]+)\/relationships$/.exec(path))) return handleTies(method, id(m), body);
    if ((m = /^\/api\/stories\/([^/]+)\/manuscript$/.exec(path))) return handleManuscript(method, id(m));
    if ((m = /^\/api\/stories\/([^/]+)\/manuscript\/prose$/.exec(path))) return handleProse(method, id(m));
    if ((m = /^\/api\/stories\/([^/]+)\/beats$/.exec(path))) return handleSheet(method, id(m));
    if ((m = /^\/api\/stories\/([^/]+)\/beats\/([^/]+)$/.exec(path)))
      return handleBeat(method, id(m), decodeURIComponent(m[2]!), body);
    if ((m = /^\/api\/stories\/([^/]+)\/chapters\/order$/.exec(path)))
      return handleChapterOrder(method, id(m), body);
    if ((m = /^\/api\/stories\/([^/]+)\/chapters$/.exec(path))) return handleChapters(method, id(m), body);
    if ((m = /^\/api\/chapters\/([^/]+)\/scenes\/order$/.exec(path)))
      return handleSceneOrder(method, id(m), body);
    if ((m = /^\/api\/chapters\/([^/]+)\/scenes$/.exec(path))) return handleScenes(method, id(m), body);
    if ((m = /^\/api\/chapters\/([^/]+)$/.exec(path))) return handleChapter(method, id(m), body);
    if ((m = /^\/api\/scenes\/([^/]+)$/.exec(path))) return handleScene(method, id(m), body);
    if ((m = /^\/api\/relationships\/([^/]+)$/.exec(path))) return handleTie(method, id(m), body);
    if ((m = /^\/api\/characters\/([^/]+)$/.exec(path))) return handleCharacter(method, id(m), body);
    if ((m = /^\/api\/worlds\/([^/]+)\/entries$/.exec(path))) return handleEntries(method, id(m), body);
    if ((m = /^\/api\/entries\/([^/]+)$/.exec(path))) return handleEntry(method, id(m), body);
    const worlds = /^\/api\/worlds(?:\/([^/]+))?$/.exec(path);
    if (worlds) return handleWorlds(method, worlds[1] ? decodeURIComponent(worlds[1]) : undefined, body);
    const stories = /^\/api\/stories(?:\/([^/]+))?$/.exec(path);
    if (stories)
      return handleStories(
        method,
        stories[1] ? decodeURIComponent(stories[1]) : undefined,
        parsed.searchParams,
        body,
      );
    return problem(404, 'No such route.');
  };

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const url = String(input);
      if (init?.body instanceof FormData) {
        const upload = uploadOf(init.body);
        // The call is recorded with the file by name, so a test can read what was sent.
        state.calls.push({ method, url, body: { ...upload.fields, file: upload.file?.name ?? null } });
        return handle(method, url, upload);
      }
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      state.calls.push(body === undefined ? { method, url } : { method, url, body });
      return handle(method, url, body);
    }),
  );
  return state;
}
