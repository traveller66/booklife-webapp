import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { WorldError } from '@/server/features/worlds/worlds.errors';
import type { StoryInWorld, World } from '@/server/features/worlds/worlds.repository';
import type { WorldsService } from '@/server/features/worlds/worlds.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  list: vi.fn<WorldsService['list']>(),
  get: vi.fn<WorldsService['get']>(),
  create: vi.fn<WorldsService['create']>(),
  update: vi.fn<WorldsService['update']>(),
  remove: vi.fn<WorldsService['remove']>(),
};
vi.mock('@/server/features/worlds/worlds.service', () => ({ worldsService: () => service }));

import { DELETE, dynamic, GET, PATCH, runtime } from './route';

const ID = '3c9e1f2a-4b5d-4e6f-8a7b-9c0d1e2f3a4b';
const world: World = {
  id: ID,
  name: 'Earthsea',
  description: '',
  rules: '',
  entryCount: 1,
  storyCount: 1,
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};
const stories: StoryInWorld[] = [
  { id: '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f', title: 'A Wizard', status: 'idea', archived: false },
];

const context = (id = ID) => ({ params: Promise.resolve({ id }) });
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const request = (method: string, body?: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(`http://localhost:8457/api/worlds/${ID}`, {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/worlds/:id', () => {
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
    it('returns the world and the stories set in it', async () => {
      service.get.mockResolvedValue({ world, stories });
      const response = await GET(request('GET'), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ world, stories });
      expect(service.get).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID);
    });

    it('answers 404 when there is no such world, whatever the address', async () => {
      service.get.mockRejectedValue(new WorldError('not_found', 'No such world.'));
      for (const id of ['not-an-id', "' OR 1=1 --", '..%2F..%2Fetc%2Fpasswd']) {
        const response = await GET(request('GET'), context(id));
        expect(response.status).toBe(404);
        expect(await response.json()).toEqual({ error: 'No such world.' });
      }
    });

    it('answers 500 with the fallback on a surprise', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.get.mockRejectedValue(new Error('boom'));
      expect((await GET(request('GET'), context())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not read the world.', expect.any(Error));
    });
  });

  describe('PATCH', () => {
    it('applies the change', async () => {
      const renamed = { ...world, name: 'The Archipelago' };
      service.update.mockResolvedValue(renamed);
      const response = await PATCH(request('PATCH', { name: 'The Archipelago' }), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ world: renamed });
      expect(service.update).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID, { name: 'The Archipelago' });
    });

    it('runs the write guards first', async () => {
      expect(
        (await PATCH(request('PATCH', { name: 'W' }, { 'sec-fetch-site': 'cross-site' }), context())).status,
      ).toBe(403);
      expect(
        (
          await PATCH(
            request(
              'PATCH',
              { name: 'W' },
              { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' },
            ),
            context(),
          )
        ).status,
      ).toBe(415);
      expect((await PATCH(request('PATCH', '{'), context())).status).toBe(400);
      expect(service.update).not.toHaveBeenCalled();
    });

    it('answers 400 with issues, or 404', async () => {
      service.update.mockRejectedValue(
        new WorldError('invalid', 'Nothing to change.', [{ path: '', message: 'Nothing to change.' }]),
      );
      const invalid = await PATCH(request('PATCH', {}), context());
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toEqual({
        error: 'Nothing to change.',
        issues: [{ path: '', message: 'Nothing to change.' }],
      });
      service.update.mockRejectedValue(new WorldError('not_found', 'No such world.'));
      expect((await PATCH(request('PATCH', { name: 'W' }), context())).status).toBe(404);
    });

    it('answers 500 with the fallback on a surprise', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      service.update.mockRejectedValue(new Error('boom'));
      expect((await PATCH(request('PATCH', { name: 'W' }), context())).status).toBe(500);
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
      service.remove.mockRejectedValue(new WorldError('not_found', 'No such world.'));
      expect((await DELETE(request('DELETE', undefined, {}), context())).status).toBe(404);
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.remove.mockRejectedValue(new Error('boom'));
      expect((await DELETE(request('DELETE', undefined, {}), context())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not delete the world.', expect.any(Error));
    });
  });

  it('carries every security header on every answer', async () => {
    service.get.mockResolvedValue({ world, stories });
    service.update.mockRejectedValue(new WorldError('not_found', 'No such world.'));
    service.remove.mockResolvedValue(undefined);
    const responses = [
      await GET(request('GET'), context()),
      await PATCH(request('PATCH', { name: 'W' }), context()),
      await DELETE(request('DELETE', undefined, {}), context()),
      await DELETE(request('DELETE', undefined, { 'sec-fetch-site': 'cross-site' }), context()),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
