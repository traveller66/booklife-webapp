import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { EntryError } from '@/server/features/world-entries/world-entries.errors';
import type { Entry, EntrySummary } from '@/server/features/world-entries/world-entries.repository';
import type { EntriesService } from '@/server/features/world-entries/world-entries.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  list: vi.fn<EntriesService['list']>(),
  get: vi.fn<EntriesService['get']>(),
  create: vi.fn<EntriesService['create']>(),
  update: vi.fn<EntriesService['update']>(),
  remove: vi.fn<EntriesService['remove']>(),
};
vi.mock('@/server/features/world-entries/world-entries.service', () => ({ entriesService: () => service }));

import { dynamic, GET, POST, runtime } from './route';

const WORLD = '3c9e1f2a-4b5d-4e6f-8a7b-9c0d1e2f3a4b';
const entry: Entry = {
  id: '8d1e2f3a-4b5c-4d6e-9f0a-1b2c3d4e5f6a',
  worldId: WORLD,
  parentId: null,
  artAssetId: null,
  kind: 'location',
  name: 'Roke',
  summary: '',
  body: '',
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};
/** What the list gives: the entry without its write-up. */
const summary: EntrySummary = {
  id: entry.id,
  worldId: entry.worldId,
  parentId: entry.parentId,
  artAssetId: entry.artAssetId,
  kind: entry.kind,
  name: entry.name,
  summary: entry.summary,
  createdAt: entry.createdAt,
  updatedAt: entry.updatedAt,
};

const context = (id = WORLD) => ({ params: Promise.resolve({ id }) });
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const request = (method: string, body?: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(`http://localhost:8457/api/worlds/${WORLD}/entries`, {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/worlds/:id/entries', () => {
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
    it('lists everything in the world', async () => {
      service.list.mockResolvedValue([summary]);
      const response = await GET(request('GET'), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ entries: [summary] });
      expect(service.list).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, WORLD);
    });

    it('answers 404 for no such world, and 500 on a surprise', async () => {
      service.list.mockRejectedValue(new EntryError('not_found', 'No such world.'));
      const missing = await GET(request('GET'), context('nope'));
      expect(missing.status).toBe(404);
      expect(await missing.json()).toEqual({ error: 'No such world.' });
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.list.mockRejectedValue(new Error('boom'));
      expect((await GET(request('GET'), context())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not read the world’s entries.', expect.any(Error));
    });
  });

  describe('POST', () => {
    it('creates and answers 201 with where the entry lives', async () => {
      service.create.mockResolvedValue(entry);
      const response = await POST(request('POST', { name: 'Roke' }), context());
      expect(response.status).toBe(201);
      expect(response.headers.get('Location')).toBe(`/api/entries/${entry.id}`);
      expect(await response.json()).toEqual({ entry });
      expect(service.create).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, WORLD, { name: 'Roke' });
    });

    it('runs the write guards first', async () => {
      expect(
        (await POST(request('POST', { name: 'R' }, { 'sec-fetch-site': 'cross-site' }), context())).status,
      ).toBe(403);
      expect(
        (await POST(request('POST', { name: 'R' }, { 'sec-fetch-site': 'same-origin' }), context())).status,
      ).toBe(415);
      expect((await POST(request('POST', 'not json'), context())).status).toBe(400);
      expect(service.create).not.toHaveBeenCalled();
    });

    it('answers 400 for a parent in another world, 404 for no such world', async () => {
      service.create.mockRejectedValue(
        new EntryError('parent_not_found', 'That entry is not in this world.', [
          { path: 'parentId', message: 'That entry is not in this world.' },
        ]),
      );
      const stray = await POST(request('POST', { name: 'R', parentId: entry.id }), context());
      expect(stray.status).toBe(400);
      expect(await stray.json()).toEqual({
        error: 'That entry is not in this world.',
        issues: [{ path: 'parentId', message: 'That entry is not in this world.' }],
      });
      service.create.mockRejectedValue(new EntryError('not_found', 'No such world.'));
      expect((await POST(request('POST', { name: 'R' }), context())).status).toBe(404);
    });

    it('answers 500 with the fallback on a surprise', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.create.mockRejectedValue(new Error('boom'));
      expect((await POST(request('POST', { name: 'R' }), context())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not save the entry.', expect.any(Error));
    });
  });

  it('carries every security header on every answer', async () => {
    service.list.mockResolvedValue([]);
    service.create.mockRejectedValue(new EntryError('not_found', 'No such world.'));
    const responses = [
      await GET(request('GET'), context()),
      await POST(request('POST', { name: 'R' }), context()),
      await POST(request('POST', { name: 'R' }, { 'sec-fetch-site': 'cross-site' }), context()),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
