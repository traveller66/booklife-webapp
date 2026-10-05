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

import { dynamic, POST, runtime } from './route';

const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const chapter: Chapter = {
  id: '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f',
  storyId: STORY,
  position: 1,
  title: 'One',
  summary: '',
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};

const context = (id = STORY) => ({ params: Promise.resolve({ id }) });
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const post = (body: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(`http://localhost:8457/api/stories/${STORY}/chapters`, {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/stories/:id/chapters', () => {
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

  it('creates and answers 201 with the chapter’s own address', async () => {
    service.create.mockResolvedValue(chapter);
    const response = await POST(post({ title: 'One' }), context());
    expect(response.status).toBe(201);
    expect(response.headers.get('location')).toBe(`/api/chapters/${chapter.id}`);
    expect(await response.json()).toEqual({ chapter });
    expect(service.create).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, STORY, { title: 'One' });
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

  it('answers 400 with the issues when the body is wrong', async () => {
    const issues = [{ path: 'title', message: 'A title is at most 200 characters.' }];
    service.create.mockRejectedValue(
      new ChapterError('invalid', 'That chapter cannot be saved as it is.', issues),
    );
    const response = await POST(post({ title: 'x' }), context());
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'That chapter cannot be saved as it is.', issues });
  });

  it('answers 404 when the story is not this account’s', async () => {
    service.create.mockRejectedValue(new ChapterError('not_found', 'No such story.'));
    const response = await POST(post({}), context());
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'No such story.' });
  });

  it('answers 500 with the fallback on a surprise, and logs the real error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    service.create.mockRejectedValue(new Error('boom'));
    expect((await POST(post({}), context())).status).toBe(500);
    expect(log).toHaveBeenCalledWith('Could not save the chapter.', expect.any(Error));
  });

  it('carries every security header on every answer', async () => {
    service.create.mockResolvedValue(chapter);
    const responses = [
      await POST(post({}), context()),
      await POST(post({}, { 'sec-fetch-site': 'cross-site' }), context()),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
