import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { StoryError } from '@/server/features/stories/stories.errors';
import type { Story } from '@/server/features/stories/stories.repository';
import type { StoriesService } from '@/server/features/stories/stories.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  list: vi.fn<StoriesService['list']>(),
  get: vi.fn<StoriesService['get']>(),
  create: vi.fn<StoriesService['create']>(),
  update: vi.fn<StoriesService['update']>(),
  remove: vi.fn<StoriesService['remove']>(),
};
vi.mock('@/server/features/stories/stories.service', () => ({ storiesService: () => service }));

import { DELETE, dynamic, GET, PATCH, runtime } from './route';

const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const story: Story = {
  id: ID,
  worldId: null,
  title: 'Mist',
  kind: 'novel',
  status: 'idea',
  synopsis: '',
  targetWords: null,
  chapterCount: 0,
  wordCount: 0,
  archivedAt: null,
  createdAt: '2026-10-03T20:00:00.000Z',
  updatedAt: '2026-10-03T20:00:00.000Z',
};

const context = (id = ID) => ({ params: Promise.resolve({ id }) });
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const request = (method: string, body?: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(`http://localhost:8457/api/stories/${ID}`, {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/stories/:id', () => {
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
    it('returns the story', async () => {
      service.get.mockResolvedValue(story);
      const response = await GET(request('GET'), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ story });
      expect(service.get).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID);
    });

    it('answers 404 when there is no such story', async () => {
      service.get.mockRejectedValue(new StoryError('not_found', 'No such story.'));
      const response = await GET(request('GET'), context('not-an-id'));
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'No such story.' });
    });
  });

  describe('PATCH', () => {
    it('applies the change', async () => {
      const renamed = { ...story, title: 'Mist and Light' };
      service.update.mockResolvedValue(renamed);
      const response = await PATCH(request('PATCH', { title: 'Mist and Light' }), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ story: renamed });
      expect(service.update).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID, { title: 'Mist and Light' });
    });

    it('runs the write guards first', async () => {
      expect(
        (await PATCH(request('PATCH', { title: 'T' }, { 'sec-fetch-site': 'cross-site' }), context())).status,
      ).toBe(403);
      expect(
        (
          await PATCH(
            request(
              'PATCH',
              { title: 'T' },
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
        new StoryError('invalid', 'Nothing to change.', [{ path: '', message: 'Nothing to change.' }]),
      );
      const invalid = await PATCH(request('PATCH', {}), context());
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toEqual({
        error: 'Nothing to change.',
        issues: [{ path: '', message: 'Nothing to change.' }],
      });
      service.update.mockRejectedValue(new StoryError('not_found', 'No such story.'));
      expect((await PATCH(request('PATCH', { title: 'T' }), context())).status).toBe(404);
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
      expect(service.remove).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID, {});
    });

    it('hands the cast choice on from the query string, and a refused one is a 400', async () => {
      service.remove.mockResolvedValue(undefined);
      const asked = await DELETE(
        new NextRequest(`http://localhost:8457/api/stories/${ID}?characters=delete`, {
          method: 'DELETE',
          headers: { 'sec-fetch-site': 'same-origin' },
        }),
        context(),
      );
      expect(asked.status).toBe(204);
      expect(service.remove).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID, { characters: 'delete' });

      service.remove.mockRejectedValue(
        new StoryError('invalid', 'That is not a way to delete a story.', [
          { path: 'characters', message: 'Invalid option' },
        ]),
      );
      const refused = await DELETE(
        new NextRequest(`http://localhost:8457/api/stories/${ID}?characters=burn`, {
          method: 'DELETE',
          headers: { 'sec-fetch-site': 'same-origin' },
        }),
        context(),
      );
      expect(refused.status).toBe(400);
      expect(await refused.json()).toMatchObject({ error: 'That is not a way to delete a story.' });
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
      service.remove.mockRejectedValue(new StoryError('not_found', 'No such story.'));
      expect((await DELETE(request('DELETE', undefined, {}), context())).status).toBe(404);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      service.remove.mockRejectedValue(new Error('boom'));
      expect((await DELETE(request('DELETE', undefined, {}), context())).status).toBe(500);
    });
  });

  it('carries every security header on every answer', async () => {
    service.get.mockResolvedValue(story);
    service.update.mockRejectedValue(new StoryError('not_found', 'No such story.'));
    service.remove.mockResolvedValue(undefined);
    const responses = [
      await GET(request('GET'), context()),
      await PATCH(request('PATCH', { title: 'T' }), context()),
      await DELETE(request('DELETE', undefined, {}), context()),
      await DELETE(request('DELETE', undefined, { 'sec-fetch-site': 'cross-site' }), context()),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
