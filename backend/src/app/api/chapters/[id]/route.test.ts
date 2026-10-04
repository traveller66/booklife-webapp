import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { ChapterError } from '@/server/features/chapters/chapters.errors';
import type { Chapter } from '@/server/features/chapters/chapters.repository';
import type { ChaptersService } from '@/server/features/chapters/chapters.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  manuscript: vi.fn<ChaptersService['manuscript']>(),
  get: vi.fn<ChaptersService['get']>(),
  create: vi.fn<ChaptersService['create']>(),
  update: vi.fn<ChaptersService['update']>(),
  remove: vi.fn<ChaptersService['remove']>(),
  reorder: vi.fn<ChaptersService['reorder']>(),
};
vi.mock('@/server/features/chapters/chapters.service', () => ({ chaptersService: () => service }));

import { DELETE, dynamic, GET, PATCH, runtime } from './route';

const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const chapter: Chapter = {
  id: ID,
  storyId: '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f',
  position: 1,
  title: 'One',
  summary: '',
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};

const context = (id = ID) => ({ params: Promise.resolve({ id }) });
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const url = `http://localhost:8457/api/chapters/${ID}`;
const get = () => new NextRequest(url);
const patch = (body: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(url, {
    method: 'PATCH',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const del = (headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }) =>
  new NextRequest(url, { method: 'DELETE', headers });

describe('/api/chapters/:id', () => {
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
    it('returns the chapter', async () => {
      service.get.mockResolvedValue(chapter);
      const response = await GET(get(), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ chapter });
      expect(service.get).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID);
    });

    it('answers 404 when there is no such chapter', async () => {
      service.get.mockRejectedValue(new ChapterError('not_found', 'No such chapter.'));
      const response = await GET(get(), context('nope'));
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'No such chapter.' });
    });

    it('answers 500 with the fallback on a surprise', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.get.mockRejectedValue(new Error('boom'));
      expect((await GET(get(), context())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not read the chapter.', expect.any(Error));
    });
  });

  describe('PATCH', () => {
    it('updates and answers 200 with the chapter as saved', async () => {
      service.update.mockResolvedValue({ ...chapter, title: 'First Light' });
      const response = await PATCH(patch({ title: 'First Light' }), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ chapter: { ...chapter, title: 'First Light' } });
      expect(service.update).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID, { title: 'First Light' });
    });

    it('runs the write guards first, without touching the service', async () => {
      expect((await PATCH(patch({ title: 'T' }, { 'sec-fetch-site': 'cross-site' }), context())).status).toBe(
        403,
      );
      expect(
        (
          await PATCH(
            patch({ title: 'T' }, { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' }),
            context(),
          )
        ).status,
      ).toBe(415);
      expect((await PATCH(patch('{'), context())).status).toBe(400);
      expect(service.update).not.toHaveBeenCalled();
    });

    it('answers 400 with the issues, and 404 for no such chapter', async () => {
      const issues = [{ path: '', message: 'Nothing to change.' }];
      service.update.mockRejectedValueOnce(
        new ChapterError('invalid', 'That change cannot be saved as it is.', issues),
      );
      const refused = await PATCH(patch({}), context());
      expect(refused.status).toBe(400);
      expect(await refused.json()).toEqual({ error: 'That change cannot be saved as it is.', issues });
      service.update.mockRejectedValueOnce(new ChapterError('not_found', 'No such chapter.'));
      expect((await PATCH(patch({ title: 'T' }), context())).status).toBe(404);
    });

    it('answers 500 with the fallback on a surprise', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      service.update.mockRejectedValue(new Error('boom'));
      expect((await PATCH(patch({ title: 'T' }), context())).status).toBe(500);
    });
  });

  describe('DELETE', () => {
    it('deletes and answers 204 with no body', async () => {
      service.remove.mockResolvedValue(undefined);
      const response = await DELETE(del(), context());
      expect(response.status).toBe(204);
      expect(await response.text()).toBe('');
      expect(service.remove).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID);
    });

    it('refuses a stranger before touching the service', async () => {
      expect((await DELETE(del({ 'sec-fetch-site': 'cross-site' }), context())).status).toBe(403);
      expect(service.remove).not.toHaveBeenCalled();
    });

    it('answers 404 for no such chapter, and 500 on a surprise', async () => {
      service.remove.mockRejectedValueOnce(new ChapterError('not_found', 'No such chapter.'));
      expect((await DELETE(del(), context())).status).toBe(404);
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.remove.mockRejectedValueOnce(new Error('boom'));
      expect((await DELETE(del(), context())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not delete the chapter.', expect.any(Error));
    });
  });

  it('carries every security header on every answer', async () => {
    service.get.mockResolvedValue(chapter);
    service.update.mockResolvedValue(chapter);
    service.remove.mockResolvedValue(undefined);
    const responses = [
      await GET(get(), context()),
      await PATCH(patch({ title: 'T' }), context()),
      await DELETE(del(), context()),
      await DELETE(del({ 'sec-fetch-site': 'cross-site' }), context()),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
