import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { WorldError } from '@/server/features/worlds/worlds.errors';
import type { World } from '@/server/features/worlds/worlds.repository';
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

import { dynamic, GET, POST, runtime } from './route';

/** A GET of the route, as the site sends it. */
const reading = () => new NextRequest('http://localhost:8457/api/worlds');

const world: World = {
  id: '3c9e1f2a-4b5d-4e6f-8a7b-9c0d1e2f3a4b',
  name: 'Earthsea',
  description: '',
  rules: '',
  entryCount: 0,
  storyCount: 0,
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};

const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const post = (body: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest('http://localhost:8457/api/worlds', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/worlds', () => {
  beforeEach(() => {
    for (const fn of Object.values(service)) fn.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('never caches and runs on Node', () => {
    expect(dynamic).toBe('force-dynamic');
    expect(runtime).toBe('nodejs');
  });

  describe('GET', () => {
    it('lists the account’s worlds', async () => {
      service.list.mockResolvedValue([world]);
      const response = await GET(reading());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ worlds: [world] });
      expect(service.list).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID);
    });

    it('answers 500 with the fallback on a surprise, and says nothing of the inside in production', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.list.mockRejectedValue(new Error('password authentication failed for user "booklife"'));
      const response = await GET(reading());
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'Could not read the worlds.' });
      expect(log).toHaveBeenCalledWith('Could not read the worlds.', expect.any(Error));
    });
  });

  describe('POST', () => {
    it('creates and answers 201 with where the world lives', async () => {
      service.create.mockResolvedValue(world);
      const response = await POST(post({ name: 'Earthsea' }));
      expect(response.status).toBe(201);
      expect(response.headers.get('Location')).toBe(`/api/worlds/${world.id}`);
      expect(await response.json()).toEqual({ world });
      expect(service.create).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, { name: 'Earthsea' });
    });

    it('runs the write guards first', async () => {
      expect((await POST(post({ name: 'W' }, { 'sec-fetch-site': 'cross-site' }))).status).toBe(403);
      expect(
        (await POST(post({ name: 'W' }, { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' })))
          .status,
      ).toBe(415);
      expect((await POST(post('{'))).status).toBe(400);
      // Valid JSON, but past the 256 KB limit.
      expect((await POST(post({ name: 'W', rules: 'x'.repeat(300_000) }))).status).toBe(400);
      expect(service.create).not.toHaveBeenCalled();
    });

    it('answers 400 with the issues', async () => {
      service.create.mockRejectedValue(
        new WorldError('invalid', 'That world cannot be saved as it is.', [
          { path: 'name', message: 'A world needs a name.' },
        ]),
      );
      const response = await POST(post({ name: '' }));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: 'That world cannot be saved as it is.',
        issues: [{ path: 'name', message: 'A world needs a name.' }],
      });
    });

    it('answers 500 with the fallback on a surprise', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.create.mockRejectedValue(new Error('boom'));
      expect((await POST(post({ name: 'W' }))).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not save the world.', expect.any(Error));
    });
  });

  it('carries every security header on every answer', async () => {
    service.list.mockResolvedValue([]);
    service.create.mockResolvedValue(world);
    const responses = [
      await GET(reading()),
      await POST(post({ name: 'W' })),
      await POST(post({ name: 'W' }, { 'sec-fetch-site': 'cross-site' })),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
