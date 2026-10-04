import { characterRoles } from '../content/site';
import { api } from './api';

/**
 * The characters API, as functions. Types mirror the backend's `Character`;
 * the labels for roles live in content/site.ts with the rest of the words.
 * A character always belongs to one story: the cast is read and added under
 * `/api/stories/:id/characters`, and one character lives at
 * `/api/characters/:id`.
 */

export type CharacterRole = keyof typeof characterRoles;

export const CHARACTER_ROLES = Object.keys(characterRoles) as CharacterRole[];

export interface Character {
  id: string;
  storyId: string;
  name: string;
  role: CharacterRole;
  traits: string;
  backstory: string;
  arc: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface NewCharacter {
  name: string;
  role?: CharacterRole;
}

/** The fields a writer can change on a profile. */
export interface CharacterPatch {
  name?: string;
  role?: CharacterRole;
  traits?: string;
  backstory?: string;
  arc?: string;
  notes?: string;
}

export const NAME_MAX = 120;
export const TRAITS_MAX = 5_000;
export const BACKSTORY_MAX = 50_000;
export const ARC_MAX = 20_000;
export const NOTES_MAX = 50_000;

const story = (id: string) => `/api/stories/${encodeURIComponent(id)}/characters` as const;
const one = (id: string) => `/api/characters/${encodeURIComponent(id)}` as const;

export function listCharacters(storyId: string): Promise<Character[]> {
  return api<{ characters: Character[] }>(story(storyId)).then((data) => data.characters);
}

export function getCharacter(id: string): Promise<Character> {
  return api<{ character: Character }>(one(id)).then((data) => data.character);
}

export function createCharacter(storyId: string, input: NewCharacter): Promise<Character> {
  return api<{ character: Character }>(story(storyId), { method: 'POST', body: input }).then(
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

/** The editable fields of a character, as the form holds them. */
export interface CharacterDraft {
  name: string;
  role: CharacterRole;
  traits: string;
  backstory: string;
  arc: string;
  notes: string;
}

export function draftOf(character: Character): CharacterDraft {
  return {
    name: character.name,
    role: character.role,
    traits: character.traits,
    backstory: character.backstory,
    arc: character.arc,
    notes: character.notes,
  };
}

/**
 * What changed between the character as loaded and the form: only those
 * fields are sent, so a save never overwrites something the writer did not
 * touch. The name is trimmed first, as the server would. Returns an empty
 * object when nothing changed.
 */
export function diffCharacter(character: Character, draft: CharacterDraft): CharacterPatch {
  const patch: CharacterPatch = {};
  const name = draft.name.trim();
  if (name !== character.name) patch.name = name;
  if (draft.role !== character.role) patch.role = draft.role;
  if (draft.traits !== character.traits) patch.traits = draft.traits;
  if (draft.backstory !== character.backstory) patch.backstory = draft.backstory;
  if (draft.arc !== character.arc) patch.arc = draft.arc;
  if (draft.notes !== character.notes) patch.notes = draft.notes;
  return patch;
}

export function isCharacterRole(value: string): value is CharacterRole {
  return (CHARACTER_ROLES as string[]).includes(value);
}
