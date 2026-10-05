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

import { dynamic, GET, runtime } from './route';

const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const manuscript: ManuscriptChapter[] = [
  {
    id: '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f',
    storyId: STORY,
    position: 1,
    title: 'One',
    summary: '',
    scenes: [],
    wordCount: 0,
    createdAt: '2026-10-04T09:00:00.000Z',
    updatedAt: '2026-10-04T09:00:00.000Z',
  },
];

const context = (id = STORY) => ({ params: Promise.resolve({ id }) });
const get = () => new NextRequest(`http://localhost:8457/api/stories/${STORY}/manuscript`);

describe('/api/stories/:id/manuscript', () => {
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

  it('returns the manuscript of the story for the current account', async () => {
    service.manuscript.mockResolvedValue(manuscript);
    const response = await GET(get(), context());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ chapters: manuscript });
    expect(service.manuscript).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, STORY);
  });

  it('answers 404 when the story is not this account’s', async () => {
    service.manuscript.mockRejectedValue(new ChapterError('not_found', 'No such story.'));
    const response = await GET(get(), context('not-an-id'));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'No such story.' });
    expect(service.manuscript).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, 'not-an-id');
  });

  it('answers 500 with the fallback on a surprise, and logs the real error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    service.manuscript.mockRejectedValue(new Error('boom'));
    const response = await GET(get(), context());
    expect(response.status).toBe(500);
    expect(log).toHaveBeenCalledWith('Could not read the manuscript.', expect.any(Error));
  });

  it('carries every security header on every answer', async () => {
    service.manuscript.mockResolvedValueOnce([]).mockRejectedValueOnce(new ChapterError('not_found', 'No.'));
    for (const response of [await GET(get(), context()), await GET(get(), context())]) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
