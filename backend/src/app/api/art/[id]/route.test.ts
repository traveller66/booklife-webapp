import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { ArtError } from '@/server/features/art/art.errors';
import type { Art } from '@/server/features/art/art.repository';
import type { ArtService } from '@/server/features/art/art.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  get: vi.fn<ArtService['get']>(),
  update: vi.fn<ArtService['update']>(),
  remove: vi.fn<ArtService['remove']>(),
};
vi.mock('@/server/features/art/art.service', () => ({ artService: () => service }));

import { DELETE, dynamic, GET, PATCH, runtime } from './route';

const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const picture: Art = {
  id: ID,
  storyId: null,
  storyTitle: null,
  characterId: null,
  characterName: null,
  kind: 'map',
  title: 'Atlas',
  altText: 'The isles.',
  mimeType: 'image/webp',
  width: 2000,
  height: 1500,
  byteSize: 123_456,
  pagePosition: null,
  createdAt: '2026-10-05T09:00:00.000Z',
  updatedAt: '2026-10-05T09:00:00.000Z',
  worldEntries: [{ id: 'e', name: 'Atlas', worldId: 'w', worldName: 'Earthsea' }],
};

const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const context = (id = ID) => ({ params: Promise.resolve({ id }) });
const request = (method: string, body?: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(`http://localhost:8457/api/art/${ID}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe('/api/art/:id', () => {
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

  it('GET answers the picture, or 404', async () => {
    service.get.mockResolvedValueOnce(picture);
    const found = await GET(request('GET'), context());
    expect(found.status).toBe(200);
    expect(await found.json()).toEqual({ picture });
    expect(service.get).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID);
    service.get.mockRejectedValueOnce(new ArtError('not_found', 'No such picture.'));
    const missing = await GET(request('GET'), context('nope'));
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'No such picture.' });
  });

  it('PATCH changes the picture, after the write guards', async () => {
    service.update.mockResolvedValue(picture);
    const changed = await PATCH(request('PATCH', { title: 'Atlas' }), context());
    expect(changed.status).toBe(200);
    expect(await changed.json()).toEqual({ picture });
    expect(service.update).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID, { title: 'Atlas' });
    expect(
      (await PATCH(request('PATCH', { title: 'T' }, { 'sec-fetch-site': 'cross-site' }), context())).status,
    ).toBe(403);
    expect(
      (await PATCH(request('PATCH', { title: 'T' }, { 'sec-fetch-site': 'same-origin' }), context())).status,
    ).toBe(415);
    expect(service.update).toHaveBeenCalledTimes(1);
  });

  it('PATCH answers 400 with the issues, and 404 for no such picture', async () => {
    const invalid = new ArtError('character_not_found', 'That character is not in this picture’s story.', [
      { path: 'characterId', message: 'That character is not in this picture’s story.' },
    ]);
    service.update.mockRejectedValueOnce(invalid);
    const refused = await PATCH(request('PATCH', { characterId: ID }), context());
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: invalid.message, issues: invalid.issues });
    service.update.mockRejectedValueOnce(new ArtError('not_found', 'No such picture.'));
    expect((await PATCH(request('PATCH', { title: 'T' }), context())).status).toBe(404);
  });

  it('DELETE answers 204, refuses a stranger, and 404s for no such picture', async () => {
    service.remove.mockResolvedValue(undefined);
    const deleted = await DELETE(
      request('DELETE', undefined, { 'sec-fetch-site': 'same-origin' }),
      context(),
    );
    expect(deleted.status).toBe(204);
    expect(service.remove).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID);
    expect(
      (
        await DELETE(
          request('DELETE', undefined, { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }),
          context(),
        )
      ).status,
    ).toBe(403);
    service.remove.mockRejectedValueOnce(new ArtError('not_found', 'No such picture.'));
    expect((await DELETE(request('DELETE', undefined, {}), context())).status).toBe(404);
    expect(service.remove).toHaveBeenCalledTimes(2);
  });

  it('answers 500 without the inside, and carries every security header', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    service.get.mockRejectedValueOnce(new Error('boom'));
    const failed = await GET(request('GET'), context());
    expect(failed.status).toBe(500);
    expect(log).toHaveBeenCalled();
    service.update.mockRejectedValueOnce(new Error('boom'));
    service.remove.mockRejectedValueOnce(new Error('boom'));
    for (const response of [
      failed,
      await PATCH(request('PATCH', { title: 'T' }), context()),
      await DELETE(request('DELETE', undefined, {}), context()),
    ]) {
      expect(response.status).toBe(500);
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
