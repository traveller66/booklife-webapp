import { vi } from 'vitest';
import type { Story } from '../lib/stories';

/**
 * A stand-in for the backend, for the page tests: `fetch` is replaced with a
 * function that keeps stories in memory and answers like the real routes do
 * (same shapes, same statuses, same refusals). Nothing here touches the
 * network. `fail(...)` makes every call fail in a chosen way.
 */

type Mode = 'ok' | 'unreachable' | 'html' | { status: number; body: unknown };

export interface FakeApi {
  stories: Story[];
  /** Every request made, oldest first. */
  calls: Array<{ method: string; url: string; body?: unknown }>;
  fail(mode: Mode): void;
  restore(): void;
}

let counter = 0;
export const stamp = '2026-10-03T20:00:00.000Z';

export function makeStory(overrides: Partial<Story> = {}): Story {
  counter += 1;
  return {
    id: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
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

export function fakeApi(initial: Story[] = []): FakeApi {
  const state: FakeApi = {
    stories: [...initial],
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

  const handle = async (method: string, url: string, body: unknown): Promise<Response> => {
    if (failure === 'unreachable') throw new TypeError('Failed to fetch');
    if (failure === 'html')
      return new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (typeof failure === 'object') return json(failure.body, failure.status);

    const parsed = new URL(url, 'http://test.local');
    const match = /^\/api\/stories(?:\/([^/]+))?$/.exec(parsed.pathname);
    if (!match) return problem(404, 'No such route.');
    const id = match[1] ? decodeURIComponent(match[1]) : undefined;

    if (!id && method === 'GET') {
      const archived = parsed.searchParams.get('archived') === 'true';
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
      Object.assign(story, fields, { updatedAt: '2026-10-03T20:05:00.000Z' });
      if (archived === true) story.archivedAt ??= '2026-10-03T20:05:00.000Z';
      if (archived === false) story.archivedAt = null;
      return json({ story });
    }
    if (method === 'DELETE') {
      state.stories = state.stories.filter((s) => s.id !== id);
      return new Response(null, { status: 204 });
    }
    return problem(405, 'Method not allowed.');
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
