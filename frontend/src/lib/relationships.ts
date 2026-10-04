import { relationshipKinds } from '../content/site';
import { api } from './api';

/**
 * The relationships API, as functions. A relationship is one row per pair
 * of characters, read from both sides; the API returns the pair in its
 * canonical order with both names, and `otherSide()` turns that into "who
 * this character is tied to" for a profile.
 */

export type RelationshipKind = keyof typeof relationshipKinds;

export const RELATIONSHIP_KINDS = Object.keys(relationshipKinds) as RelationshipKind[];

export interface RelatedCharacter {
  id: string;
  name: string;
}

export interface Relationship {
  id: string;
  storyId: string;
  characterA: RelatedCharacter;
  characterB: RelatedCharacter;
  kind: RelationshipKind;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface NewRelationship {
  characterA: string;
  characterB: string;
  kind?: RelationshipKind;
  note?: string;
}

/** The fields a writer can change: the pair itself never does. */
export interface RelationshipPatch {
  kind?: RelationshipKind;
  note?: string;
}

export const NOTE_MAX = 5_000;

const story = (id: string) => `/api/stories/${encodeURIComponent(id)}/relationships` as const;
const one = (id: string) => `/api/relationships/${encodeURIComponent(id)}` as const;

export function listRelationships(storyId: string): Promise<Relationship[]> {
  return api<{ relationships: Relationship[] }>(story(storyId)).then((data) => data.relationships);
}

export function createRelationship(storyId: string, input: NewRelationship): Promise<Relationship> {
  return api<{ relationship: Relationship }>(story(storyId), { method: 'POST', body: input }).then(
    (data) => data.relationship,
  );
}

export function updateRelationship(id: string, patch: RelationshipPatch): Promise<Relationship> {
  return api<{ relationship: Relationship }>(one(id), { method: 'PATCH', body: patch }).then(
    (data) => data.relationship,
  );
}

export function deleteRelationship(id: string): Promise<void> {
  return api<void>(one(id), { method: 'DELETE' });
}

/** True when the character is one of the pair. */
export function involves(relationship: Relationship, characterId: string): boolean {
  return relationship.characterA.id === characterId || relationship.characterB.id === characterId;
}

/** The character on the other end of the tie, seen from `characterId`. */
export function otherSide(relationship: Relationship, characterId: string): RelatedCharacter {
  return relationship.characterA.id === characterId ? relationship.characterB : relationship.characterA;
}

/** Everyone `characterId` is tied to, by the other character's name. */
export function tiesOf(relationships: Relationship[], characterId: string): Relationship[] {
  return relationships
    .filter((relationship) => involves(relationship, characterId))
    .sort(
      (a, b) =>
        otherSide(a, characterId).name.localeCompare(otherSide(b, characterId).name) ||
        a.id.localeCompare(b.id),
    );
}

export function isRelationshipKind(value: string): value is RelationshipKind {
  return (RELATIONSHIP_KINDS as string[]).includes(value);
}
