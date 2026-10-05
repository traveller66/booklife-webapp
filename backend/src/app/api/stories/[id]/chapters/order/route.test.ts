import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { ChapterError } from '@/server/features/chapters/chapters.errors';
import type { ManuscriptChapter } from '@/server/features/chapters/chapters.repository';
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

import { dynamic, PUT, runtime } from './route';

const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const A = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const B = '9c8b7a6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d';
const manuscript: ManuscriptChapter[] = [
  {
    id: B,
    storyId: STORY,
    position: 1,
    title: 'Two',
    summary: '',
    scenes: [],
    wordCount: 0,
    createdAt: '2026-10-04T09:00:00.000Z',
    updatedAt: '2026-10-04T09:00:00.000Z',
  },
];

const context = (id = STORY) => ({ params: Promise.resolve({ id }) });
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const put = (body: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(`http://localhost:8457/api/stories/${STORY}/chapters/order`, {
    method: 'PUT',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/stories/:id/chapters/order', () => {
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

  it('reorders and answers 200 with the manuscript in its new order', async () => {
    service.reorder.mockResolvedValue(manuscript);
    const response = await PUT(put({ order: [B, A] }), context());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ chapters: manuscript });
    expect(service.reorder).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, STORY, { order: [B, A] });
  });

  it('runs the write guards first, without touching the service', async () => {
    expect((await PUT(put({ order: [A] }, { 'sec-fetch-site': 'cross-site' }), context())).status).toBe(403);
    expect(
      (
        await PUT(
          put({ order: [A] }, { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' }),
          context(),
        )
      ).status,
    ).toBe(415);
    expect((await PUT(put('['), context())).status).toBe(400);
    expect(service.reorder).not.toHaveBeenCalled();
  });

  it('answers 400 with the issues when the list is not exactly the story’s chapters', async () => {
    const issues = [
      { path: 'order', message: 'The order must name every chapter of this story exactly once.' },
    ];
    service.reorder.mockRejectedValue(
      new ChapterError('invalid', 'The order must name every chapter of this story exactly once.', issues),
    );
    const response = await PUT(put({ order: [A] }), context());
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'The order must name every chapter of this story exactly once.',
      issues,
    });
  });

  it('answers 404 when the story is not this account’s', async () => {
    service.reorder.mockRejectedValue(new ChapterError('not_found', 'No such story.'));
    const response = await PUT(put({ order: [A] }), context());
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'No such story.' });
  });

  it('answers 500 with the fallback on a surprise, and logs the real error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    service.reorder.mockRejectedValue(new Error('boom'));
    expect((await PUT(put({ order: [A] }), context())).status).toBe(500);
    expect(log).toHaveBeenCalledWith('Could not reorder the chapters.', expect.any(Error));
  });

  it('carries every security header on every answer', async () => {
    service.reorder.mockResolvedValue(manuscript);
    const responses = [
      await PUT(put({ order: [A] }), context()),
      await PUT(put({ order: [A] }, { 'sec-fetch-site': 'cross-site' }), context()),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
