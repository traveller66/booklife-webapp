import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { EntryError } from '@/server/features/world-entries/world-entries.errors';
import type { Entry } from '@/server/features/world-entries/world-entries.repository';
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

import { DELETE, dynamic, GET, PATCH, runtime } from './route';

const ID = '8d1e2f3a-4b5c-4d6e-9f0a-1b2c3d4e5f6a';
const PARENT = '9e2f3a4b-5c6d-4e7f-8a0b-2c3d4e5f6a7b';
const entry: Entry = {
  id: ID,
  worldId: '3c9e1f2a-4b5d-4e6f-8a7b-9c0d1e2f3a4b',
  parentId: null,
  artAssetId: null,
  kind: 'location',
  name: 'Roke',
  summary: '',
  body: 'The isle of the wise.',
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};

const context = (id = ID) => ({ params: Promise.resolve({ id }) });
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const request = (method: string, body?: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(`http://localhost:8457/api/entries/${ID}`, {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/entries/:id', () => {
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
    it('returns the entry with its write-up', async () => {
      service.get.mockResolvedValue(entry);
      const response = await GET(request('GET'), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ entry });
      expect(service.get).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID);
    });

    it('answers 404 for no such entry, and 500 on a surprise', async () => {
      service.get.mockRejectedValue(new EntryError('not_found', 'No such entry.'));
      const missing = await GET(request('GET'), context('../../etc/passwd'));
      expect(missing.status).toBe(404);
      expect(await missing.json()).toEqual({ error: 'No such entry.' });
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.get.mockRejectedValue(new Error('boom'));
      expect((await GET(request('GET'), context())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not read the entry.', expect.any(Error));
    });
  });

  describe('PATCH', () => {
    it('applies the change, a move included', async () => {
      const moved = { ...entry, parentId: PARENT };
      service.update.mockResolvedValue(moved);
      const response = await PATCH(request('PATCH', { parentId: PARENT }), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ entry: moved });
      expect(service.update).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID, { parentId: PARENT });
    });

    it('runs the write guards first', async () => {
      expect(
        (await PATCH(request('PATCH', { name: 'R' }, { 'sec-fetch-site': 'cross-site' }), context())).status,
      ).toBe(403);
      expect(
        (await PATCH(request('PATCH', { name: 'R' }, { 'sec-fetch-site': 'same-origin' }), context())).status,
      ).toBe(415);
      expect((await PATCH(request('PATCH', '[1,'), context())).status).toBe(400);
      expect(service.update).not.toHaveBeenCalled();
    });

    it('answers 400 for a loop, with the field named, and 404 for no such entry', async () => {
      service.update.mockRejectedValue(
        new EntryError('loop', 'An entry cannot sit inside itself, or inside anything it holds.', [
          { path: 'parentId', message: 'An entry cannot sit inside itself, or inside anything it holds.' },
        ]),
      );
      const loop = await PATCH(request('PATCH', { parentId: PARENT }), context());
      expect(loop.status).toBe(400);
      expect((await loop.json()).issues).toEqual([
        { path: 'parentId', message: 'An entry cannot sit inside itself, or inside anything it holds.' },
      ]);
      service.update.mockRejectedValue(new EntryError('not_found', 'No such entry.'));
      expect((await PATCH(request('PATCH', { name: 'R' }), context())).status).toBe(404);
    });

    it('answers 500 with the fallback on a surprise', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.update.mockRejectedValue(new Error('boom'));
      expect((await PATCH(request('PATCH', { name: 'R' }), context())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not save the change.', expect.any(Error));
    });
  });

  describe('DELETE', () => {
    it('deletes and answers 204 with no body', async () => {
      service.remove.mockResolvedValue(undefined);
      const response = await DELETE(
        request('DELETE', undefined, { 'sec-fetch-site': 'same-origin' }),
        context(),
      );
      expect(response.status).toBe(204);
      expect(await response.text()).toBe('');
      expect(service.remove).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID);
    });

    it('refuses a stranger without touching the service', async () => {
      const response = await DELETE(
        request('DELETE', undefined, { 'sec-fetch-site': 'cross-site' }),
        context(),
      );
      expect(response.status).toBe(403);
      expect(service.remove).not.toHaveBeenCalled();
    });

    it('answers 404 when there was nothing to delete, and 500 on a surprise', async () => {
      service.remove.mockRejectedValue(new EntryError('not_found', 'No such entry.'));
      expect((await DELETE(request('DELETE', undefined, {}), context())).status).toBe(404);
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.remove.mockRejectedValue(new Error('boom'));
      expect((await DELETE(request('DELETE', undefined, {}), context())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not delete the entry.', expect.any(Error));
    });
  });

  it('carries every security header on every answer', async () => {
    service.get.mockResolvedValue(entry);
    service.update.mockRejectedValue(new EntryError('loop', 'An entry cannot sit inside itself.'));
    service.remove.mockResolvedValue(undefined);
    const responses = [
      await GET(request('GET'), context()),
      await PATCH(request('PATCH', { parentId: PARENT }), context()),
      await DELETE(request('DELETE', undefined, {}), context()),
      await DELETE(request('DELETE', undefined, { 'sec-fetch-site': 'cross-site' }), context()),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
