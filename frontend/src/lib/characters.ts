import { characterRoles } from '../content/site';
import { api } from './api';

/**
 * The characters API, as functions. Types mirror the backend's `Character`;
 * the labels for roles live in content/site.ts with the rest of the words.
 * A character belongs to the writer and may be in a story: the cast is read
 * and added under `/api/stories/:id/characters`, everyone at once (and a
 * character started outside any story, a sketch) at `/api/characters`, and
 * one character at `/api/characters/:id`.
 */

export type CharacterRole = keyof typeof characterRoles;

export const CHARACTER_ROLES = Object.keys(characterRoles) as CharacterRole[];

/** The sketch's longer prompts, in the order the profile shows them. */
export const SKETCH_PROMPTS = ['appearance', 'voice', 'wants', 'fears', 'wound', 'secret'] as const;
export type SketchPrompt = (typeof SKETCH_PROMPTS)[number];

export interface Character {
  id: string;
  /** The story they are in, or null for a sketch. */
  storyId: string | null;
  storyTitle: string | null;
  name: string;
  role: CharacterRole;
  traits: string;
  backstory: string;
  arc: string;
  notes: string;
  /** The sketch: one line, then the six prompts. */
  tagline: string;
  appearance: string;
  voice: string;
  wants: string;
  fears: string;
  wound: string;
  secret: string;
  createdAt: string;
  updatedAt: string;
}

/** One character on the Characters page: who, where, and the line about them. */
export interface CharacterSummary {
  id: string;
  storyId: string | null;
  storyTitle: string | null;
  storyArchived: boolean;
  name: string;
  role: CharacterRole;
  tagline: string;
  createdAt: string;
  updatedAt: string;
}

/** Someone added to a story's cast. */
export interface NewCharacter {
  name: string;
  role?: CharacterRole;
}

/** Someone started from the Characters page: a sketch unless a story is named. */
export interface NewSketch {
  name: string;
  role?: CharacterRole;
  tagline?: string;
  storyId?: string | null;
}

/** The fields a writer can change on a profile. `storyId` places, moves, or (null) takes out. */
export interface CharacterPatch {
  name?: string;
  role?: CharacterRole;
  traits?: string;
  backstory?: string;
  arc?: string;
  notes?: string;
  tagline?: string;
  appearance?: string;
  voice?: string;
  wants?: string;
  fears?: string;
  wound?: string;
  secret?: string;
  storyId?: string | null;
}

export const NAME_MAX = 120;
export const TRAITS_MAX = 5_000;
export const BACKSTORY_MAX = 50_000;
export const ARC_MAX = 20_000;
export const NOTES_MAX = 50_000;
export const TAGLINE_MAX = 200;
export const SKETCH_MAX = 5_000;

const everyone = '/api/characters' as const;
const story = (id: string) => `/api/stories/${encodeURIComponent(id)}/characters` as const;
const one = (id: string) => `/api/characters/${encodeURIComponent(id)}` as const;

export function listCharacters(storyId: string): Promise<Character[]> {
  return api<{ characters: Character[] }>(story(storyId)).then((data) => data.characters);
}

/** Everyone the writer has, sketches included, by name. */
export function listAllCharacters(): Promise<CharacterSummary[]> {
  return api<{ characters: CharacterSummary[] }>(everyone).then((data) => data.characters);
}

export function getCharacter(id: string): Promise<Character> {
  return api<{ character: Character }>(one(id)).then((data) => data.character);
}

export function createCharacter(storyId: string, input: NewCharacter): Promise<Character> {
  return api<{ character: Character }>(story(storyId), { method: 'POST', body: input }).then(
    (data) => data.character,
  );
}

/** Starts a character outside any story (a sketch), or in the story named. */
export function startCharacter(input: NewSketch): Promise<Character> {
  return api<{ character: Character }>(everyone, { method: 'POST', body: input }).then(
    (data) => data.character,
  );
}

export function updateCharacter(id: string, patch: CharacterPatch): Promise<Character> {
  return api<{ character: Character }>(one(id), { method: 'PATCH', body: patch }).then(
    (data) => data.character,
  );
}

export function deleteCharacter(id: string): Promise<void> {
  return api<void>(one(id), { method: 'DELETE' });
}

/** True for a character with no story: an idea kept until a story needs it. */
export function isSketch(character: Pick<Character, 'storyId'>): boolean {
  return character.storyId === null;
}

/** The editable fields of a character, as the form holds them; the story is '' for none. */
export interface CharacterDraft {
  name: string;
  role: CharacterRole;
  storyId: string;
  traits: string;
  backstory: string;
  arc: string;
  notes: string;
  tagline: string;
  appearance: string;
  voice: string;
  wants: string;
  fears: string;
  wound: string;
  secret: string;
}

export function draftOf(character: Character): CharacterDraft {
  return {
    name: character.name,
    role: character.role,
    storyId: character.storyId ?? '',
    traits: character.traits,
    backstory: character.backstory,
    arc: character.arc,
    notes: character.notes,
    tagline: character.tagline,
    appearance: character.appearance,
    voice: character.voice,
    wants: character.wants,
    fears: character.fears,
    wound: character.wound,
    secret: character.secret,
  };
}

/** The text fields a save compares as typed. */
const TEXTS = ['traits', 'backstory', 'arc', 'notes', ...SKETCH_PROMPTS] as const;

/**
 * What changed between the character as loaded and the form: only those
 * fields are sent, so a save never overwrites something the writer did not
 * touch. The name and the line are trimmed first, as the server would; a
 * story of '' is sent as null (out of every story). Returns an empty object
 * when nothing changed.
 */
export function diffCharacter(character: Character, draft: CharacterDraft): CharacterPatch {
  const patch: CharacterPatch = {};
  const name = draft.name.trim();
  if (name !== character.name) patch.name = name;
  if (draft.role !== character.role) patch.role = draft.role;
  const storyId = draft.storyId === '' ? null : draft.storyId;
  if (storyId !== character.storyId) patch.storyId = storyId;
  const tagline = draft.tagline.trim();
  if (tagline !== character.tagline) patch.tagline = tagline;
  for (const key of TEXTS) {
    if (draft[key] !== character[key]) patch[key] = draft[key];
  }
  return patch;
}

export function isCharacterRole(value: string): value is CharacterRole {
  return (CHARACTER_ROLES as string[]).includes(value);
}

/** A story's cast on the Characters page. */
export interface StoryCast {
  id: string;
  title: string;
  archived: boolean;
  characters: CharacterSummary[];
}

/**
 * Everyone, sorted for the Characters page: the sketches (no story) by
 * name, then each story's cast, stories by title with the put-away ones
 * last. Pure, so the page's shape is tested without a browser.
 */
export function groupByStory(characters: CharacterSummary[]): {
  sketches: CharacterSummary[];
  stories: StoryCast[];
} {
  const byName = (a: CharacterSummary, b: CharacterSummary) =>
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  const sketches = characters.filter(isSketch).sort(byName);
  const stories = new Map<string, StoryCast>();
  for (const character of characters) {
    if (character.storyId === null) continue;
    const cast = stories.get(character.storyId) ?? {
      id: character.storyId,
      title: character.storyTitle ?? '',
      archived: character.storyArchived,
      characters: [],
    };
    cast.characters.push(character);
    stories.set(character.storyId, cast);
  }
  for (const cast of stories.values()) cast.characters.sort(byName);
  return {
    sketches,
    stories: [...stories.values()].sort(
      (a, b) =>
        Number(a.archived) - Number(b.archived) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
    ),
  };
}
