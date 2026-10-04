import { vi } from 'vitest';
import type { Character } from '../lib/characters';
import type { Relationship } from '../lib/relationships';
import type { Story } from '../lib/stories';

/**
 * A stand-in for the backend, for the page tests: `fetch` is replaced with a
 * function that keeps stories, characters and relationships in memory and answers like the
 * real routes do (same shapes, same statuses, same refusals). Nothing here
 * touches the network. `fail(...)` makes every call fail in a chosen way.
 */

type Mode = 'ok' | 'unreachable' | 'html' | { status: number; body: unknown };

export interface FakeApi {
  stories: Story[];
  characters: Character[];
  relationships: Relationship[];
  /** Every request made, oldest first. */
  calls: Array<{ method: string; url: string; body?: unknown }>;
  fail(mode: Mode): void;
  restore(): void;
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
    archivedAt: null,
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  };
}

export function makeCharacter(storyId: string, overrides: Partial<Character> = {}): Character {
  const id = nextId();
  return {
    id,
    storyId,
    name: `Character ${counter}`,
    role: 'supporting',
    traits: '',
    backstory: '',
    arc: '',
    notes: '',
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
    storyId: a.storyId,
    characterA: { id: first.id, name: first.name },
    characterB: { id: second.id, name: second.name },
    kind: 'friend',
    note: '',
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  };
}

export function fakeApi(
  initialStories: Story[] = [],
  initialCharacters: Character[] = [],
  initialRelationships: Relationship[] = [],
): FakeApi {
  const state: FakeApi = {
    stories: [...initialStories],
    characters: [...initialCharacters],
    relationships: [...initialRelationships],
    calls: [],
    fail(mode) {
      failure = mode;
    },
    restore() {
      vi.unstubAllGlobals();
    },
  };
  let failure: Mode = 'ok';

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const problem = (status: number, error: string, issues: unknown[] = []) => json({ error, issues }, status);
  const byName = (a: Character, b: Character) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

  const handleStories = (method: string, id: string | undefined, query: URLSearchParams, body: unknown) => {
    if (!id && method === 'GET') {
      const archived = query.get('archived') === 'true';
      return json({ stories: state.stories.filter((s) => (s.archivedAt !== null) === archived) });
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
    if (method === 'GET') return json({ story });
    if (method === 'PATCH') {
      const patch = body as Partial<Story> & { archived?: boolean };
      if (Object.keys(patch).length === 0)
        return problem(400, 'That change cannot be saved as it is.', [
          { path: '', message: 'Nothing to change.' },
        ]);
      if (patch.title !== undefined && patch.title.trim() === '')
        return problem(400, 'That change cannot be saved as it is.', [
          { path: 'title', message: 'A story needs a title.' },
        ]);
      const { archived, ...fields } = patch;
      Object.assign(story, fields, { updatedAt: later });
      if (archived === true) story.archivedAt ??= later;
      if (archived === false) story.archivedAt = null;
      return json({ story });
    }
    if (method === 'DELETE') {
      state.stories = state.stories.filter((s) => s.id !== id);
      state.characters = state.characters.filter((c) => c.storyId !== id);
      state.relationships = state.relationships.filter((r) => r.storyId !== id);
      return new Response(null, { status: 204 });
    }
    return problem(405, 'Method not allowed.');
  };

  const handleCast = (method: string, storyId: string, body: unknown) => {
    const story = state.stories.find((s) => s.id === storyId);
    if (!story) return problem(404, 'No such story.');
    if (method === 'GET')
      return json({ characters: state.characters.filter((c) => c.storyId === storyId).sort(byName) });
    if (method === 'POST') {
      const input = body as Partial<Character>;
      const name = typeof input.name === 'string' ? input.name.trim() : '';
      if (!name)
        return problem(400, 'That character cannot be saved as it is.', [
          { path: 'name', message: 'A character needs a name.' },
        ]);
      const character = makeCharacter(storyId, { name, role: input.role ?? 'supporting' });
      state.characters.push(character);
      return json({ character }, 201);
    }
    return problem(405, 'Method not allowed.');
  };

  const handleCharacter = (method: string, id: string, body: unknown) => {
    const character = state.characters.find((c) => c.id === id);
    if (!character) return problem(404, 'No such character.');
    if (method === 'GET') return json({ character });
    if (method === 'PATCH') {
      const patch = body as Partial<Character>;
      if (Object.keys(patch).length === 0)
        return problem(400, 'That change cannot be saved as it is.', [
          { path: '', message: 'Nothing to change.' },
        ]);
      if (patch.name !== undefined && patch.name.trim() === '')
        return problem(400, 'That change cannot be saved as it is.', [
          { path: 'name', message: 'A character needs a name.' },
        ]);
      Object.assign(character, patch, { updatedAt: later });
      return json({ character });
    }
    if (method === 'DELETE') {
      state.characters = state.characters.filter((c) => c.id !== id);
      state.relationships = state.relationships.filter(
        (r) => r.characterA.id !== id && r.characterB.id !== id,
      );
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
      if (Object.keys(patch).length === 0)
        return problem(400, 'That change cannot be saved as it is.', [
          { path: '', message: 'Nothing to change.' },
        ]);
      Object.assign(relationship, patch, { updatedAt: later });
      return json({ relationship: withNames(relationship) });
    }
    if (method === 'DELETE') {
      state.relationships = state.relationships.filter((r) => r.id !== id);
      return new Response(null, { status: 204 });
    }
    return problem(405, 'Method not allowed.');
  };

  const handle = async (method: string, url: string, body: unknown): Promise<Response> => {
    if (failure === 'unreachable') throw new TypeError('Failed to fetch');
    if (failure === 'html')
      return new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (typeof failure === 'object') return json(failure.body, failure.status);

    const parsed = new URL(url, 'http://test.local');
    const cast = /^\/api\/stories\/([^/]+)\/characters$/.exec(parsed.pathname);
    if (cast) return handleCast(method, decodeURIComponent(cast[1]!), body);
    const ties = /^\/api\/stories\/([^/]+)\/relationships$/.exec(parsed.pathname);
    if (ties) return handleTies(method, decodeURIComponent(ties[1]!), body);
    const tie = /^\/api\/relationships\/([^/]+)$/.exec(parsed.pathname);
    if (tie) return handleTie(method, decodeURIComponent(tie[1]!), body);
    const character = /^\/api\/characters\/([^/]+)$/.exec(parsed.pathname);
    if (character) return handleCharacter(method, decodeURIComponent(character[1]!), body);
    const stories = /^\/api\/stories(?:\/([^/]+))?$/.exec(parsed.pathname);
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
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      state.calls.push(body === undefined ? { method, url } : { method, url, body });
      return handle(method, url, body);
    }),
  );
  return state;
}
