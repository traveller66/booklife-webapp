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

import { dynamic, GET, POST, runtime } from './route';

const story: Story = {
  id: '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f',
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

const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const get = (url = 'http://localhost:8457/api/stories') => new NextRequest(url);
const post = (body: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest('http://localhost:8457/api/stories', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/stories', () => {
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
    it('lists the shelf for the current account', async () => {
      service.list.mockResolvedValue([story]);
      const response = await GET(get());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ stories: [story] });
      expect(service.list).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, {});
    });

    it('passes the query string through as plain keys and values', async () => {
      service.list.mockResolvedValue([]);
      await GET(get('http://localhost:8457/api/stories?archived=true'));
      expect(service.list).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, { archived: 'true' });
    });

    it('answers 400 with the issues when the service refuses the query', async () => {
      service.list.mockRejectedValue(
        new StoryError('invalid', 'That is not a view of the shelf.', [{ path: 'archived', message: 'bad' }]),
      );
      const response = await GET(get('http://localhost:8457/api/stories?archived=maybe'));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: 'That is not a view of the shelf.',
        issues: [{ path: 'archived', message: 'bad' }],
      });
    });

    it('answers 500 and logs when something unexpected breaks', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.list.mockRejectedValue(new Error('boom'));
      const response = await GET(get());
      expect(response.status).toBe(500);
      expect(log).toHaveBeenCalled();
    });
  });

  describe('POST', () => {
    it('creates a story and points at it', async () => {
      service.create.mockResolvedValue(story);
      const response = await POST(post({ title: 'Mist' }));
      expect(response.status).toBe(201);
      expect(response.headers.get('Location')).toBe(`/api/stories/${story.id}`);
      expect(await response.json()).toEqual({ story });
      expect(service.create).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, { title: 'Mist' });
    });

    it('refuses a stranger (403), a non-JSON type (415) and a broken body (400) before the service sees anything', async () => {
      const stranger = await POST(post({ title: 'Mist' }, { ...fromSite, 'sec-fetch-site': 'cross-site' }));
      expect(stranger.status).toBe(403);
      const plain = await POST(
        post({ title: 'Mist' }, { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' }),
      );
      expect(plain.status).toBe(415);
      const broken = await POST(post('{"title":'));
      expect(broken.status).toBe(400);
      expect(service.create).not.toHaveBeenCalled();
    });

    it('answers 400 with the issues when the body is wrong', async () => {
      service.create.mockRejectedValue(
        new StoryError('invalid', 'That story cannot be saved as it is.', [
          { path: 'title', message: 'A story needs a title.' },
        ]),
      );
      const response = await POST(post({ title: '' }));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: 'That story cannot be saved as it is.',
        issues: [{ path: 'title', message: 'A story needs a title.' }],
      });
    });

    it('answers 400 when the world is not this account’s', async () => {
      service.create.mockRejectedValue(new StoryError('world_not_found', 'That world does not exist.'));
      expect((await POST(post({ title: 'T', worldId: story.id }))).status).toBe(400);
    });

    it('answers 500 without the inside of the error in production', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.stubEnv('NODE_ENV', 'production');
      service.create.mockRejectedValue(new Error('relation "stories" does not exist at /srv/app'));
      const response = await POST(post({ title: 'Mist' }));
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'Could not save the story.' });
      vi.unstubAllEnvs();
    });
  });

  it('carries every security header on every answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    service.list.mockResolvedValue([]);
    service.create.mockRejectedValue(new Error('x'));
    const responses = [
      await GET(get()),
      await POST(post({ title: 'Mist' })),
      await POST(post({}, { 'sec-fetch-site': 'cross-site' })),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
