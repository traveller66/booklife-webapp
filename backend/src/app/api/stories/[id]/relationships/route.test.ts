import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { RelationshipError } from '@/server/features/relationships/relationships.errors';
import type { Relationship } from '@/server/features/relationships/relationships.repository';
import type { RelationshipsService } from '@/server/features/relationships/relationships.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  list: vi.fn<RelationshipsService['list']>(),
  get: vi.fn<RelationshipsService['get']>(),
  create: vi.fn<RelationshipsService['create']>(),
  update: vi.fn<RelationshipsService['update']>(),
  remove: vi.fn<RelationshipsService['remove']>(),
};
vi.mock('@/server/features/relationships/relationships.service', () => ({
  relationshipsService: () => service,
}));

import { dynamic, GET, POST, runtime } from './route';

const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const A = '1a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const B = '2b4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const relationship: Relationship = {
  id: '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f',
  storyId: STORY,
  characterA: { id: A, name: 'Ash' },
  characterB: { id: B, name: 'Wren' },
  kind: 'rival',
  note: '',
  createdAt: '2026-10-04T18:00:00.000Z',
  updatedAt: '2026-10-04T18:00:00.000Z',
};

const context = (id = STORY) => ({ params: Promise.resolve({ id }) });
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const url = `http://localhost:8457/api/stories/${STORY}/relationships`;
const post = (body: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(url, {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/stories/:id/relationships', () => {
  beforeEach(() => {
    for (const fn of Object.values(service)) fn.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('never caches and runs on Node', () => {
    expect(dynamic).toBe('force-dynamic');
    expect(runtime).toBe('nodejs');
  });

  describe('GET', () => {
    it('lists the story’s relationships for the current account', async () => {
      service.list.mockResolvedValue([relationship]);
      const response = await GET(new NextRequest(url), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ relationships: [relationship] });
      expect(service.list).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, STORY);
    });

    it('answers 404 when the story is not this account’s, and 500 on a surprise', async () => {
      service.list.mockRejectedValue(new RelationshipError('not_found', 'No such story.'));
      const missing = await GET(new NextRequest(url), context('nope'));
      expect(missing.status).toBe(404);
      expect(await missing.json()).toEqual({ error: 'No such story.' });
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.list.mockRejectedValue(new Error('boom'));
      expect((await GET(new NextRequest(url), context())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not read the relationships.', expect.any(Error));
    });
  });

  describe('POST', () => {
    it('creates and answers 201 with the relationship’s own address', async () => {
      service.create.mockResolvedValue(relationship);
      const response = await POST(post({ characterA: B, characterB: A, kind: 'rival' }), context());
      expect(response.status).toBe(201);
      expect(response.headers.get('location')).toBe(`/api/relationships/${relationship.id}`);
      expect(await response.json()).toEqual({ relationship });
      expect(service.create).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, STORY, {
        characterA: B,
        characterB: A,
        kind: 'rival',
      });
    });

    it('runs the write guards first, without touching the service', async () => {
      expect((await POST(post({}, { 'sec-fetch-site': 'cross-site' }), context())).status).toBe(403);
      expect(
        (await POST(post({}, { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' }), context()))
          .status,
      ).toBe(415);
      expect((await POST(post('{'), context())).status).toBe(400);
      expect(service.create).not.toHaveBeenCalled();
    });

    it('answers 400 with the issues for a bad body, a stranger character, or a pair already linked', async () => {
      for (const [code, message, path] of [
        ['invalid', 'That relationship cannot be saved as it is.', 'characterB'],
        ['character_not_found', 'Both characters must be in this story.', 'characterA'],
        ['already_linked', 'Those two are already linked.', 'characterB'],
      ] as const) {
        const issues = [{ path, message: 'why' }];
        service.create.mockRejectedValue(new RelationshipError(code, message, issues));
        const response = await POST(post({ characterA: A, characterB: B }), context());
        expect(response.status, code).toBe(400);
        expect(await response.json()).toEqual({ error: message, issues });
      }
    });

    it('answers 404 when the story is not this account’s, and 500 on a surprise', async () => {
      service.create.mockRejectedValue(new RelationshipError('not_found', 'No such story.'));
      expect((await POST(post({ characterA: A, characterB: B }), context())).status).toBe(404);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      service.create.mockRejectedValue(new Error('boom'));
      expect((await POST(post({ characterA: A, characterB: B }), context())).status).toBe(500);
    });
  });

  it('carries every security header on every answer', async () => {
    service.list.mockResolvedValue([]);
    service.create.mockResolvedValue(relationship);
    const responses = [
      await GET(new NextRequest(url), context()),
      await POST(post({ characterA: A, characterB: B }), context()),
      await POST(post({}, { 'sec-fetch-site': 'cross-site' }), context()),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
