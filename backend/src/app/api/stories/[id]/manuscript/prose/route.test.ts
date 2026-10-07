import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { ChapterError } from '@/server/features/chapters/chapters.errors';
import type { ProseChapter } from '@/server/features/chapters/chapters.repository';
import type { ChaptersService } from '@/server/features/chapters/chapters.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  manuscript: vi.fn<ChaptersService['manuscript']>(),
  prose: vi.fn<ChaptersService['prose']>(),
  get: vi.fn<ChaptersService['get']>(),
  create: vi.fn<ChaptersService['create']>(),
  update: vi.fn<ChaptersService['update']>(),
  remove: vi.fn<ChaptersService['remove']>(),
  reorder: vi.fn<ChaptersService['reorder']>(),
};
vi.mock('@/server/features/chapters/chapters.service', () => ({ chaptersService: () => service }));

import { dynamic, GET, runtime } from './route';

const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const prose: ProseChapter[] = [
  {
    id: '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f',
    position: 1,
    title: 'One',
    scenes: [{ id: '9c8b7a6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d', position: 1, title: '', body: 'It began.' }],
  },
];

const context = (id = STORY) => ({ params: Promise.resolve({ id }) });
const get = () => new NextRequest(`http://localhost:8457/api/stories/${STORY}/manuscript/prose`);

describe('/api/stories/:id/manuscript/prose', () => {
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

  it('returns the book with its prose for the current account, and nothing is cached', async () => {
    service.prose.mockResolvedValue(prose);
    const response = await GET(get(), context());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ chapters: prose });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(service.prose).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, STORY);
    expect(service.manuscript).not.toHaveBeenCalled();
  });

  it('answers 404 when the story is not this account’s, whatever the address held', async () => {
    service.prose.mockRejectedValue(new ChapterError('not_found', 'No such story.'));
    for (const id of ['not-an-id', "' OR 1=1 --", '../../etc/passwd', '%00', 'x'.repeat(5000)]) {
      const response = await GET(get(), context(id));
      expect(response.status, id).toBe(404);
      expect(await response.json()).toEqual({ error: 'No such story.' });
      expect(service.prose).toHaveBeenLastCalledWith(LOCAL_ACCOUNT_ID, id);
    }
  });

  it('answers 500 with the fallback on a surprise, and logs the real error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    service.prose.mockRejectedValue(new Error('boom'));
    const response = await GET(get(), context());
    expect(response.status).toBe(500);
    expect(log).toHaveBeenCalledWith('Could not read the manuscript.', expect.any(Error));
  });

  it('carries every security header on every answer', async () => {
    service.prose.mockResolvedValueOnce([]).mockRejectedValueOnce(new ChapterError('not_found', 'No.'));
    for (const response of [await GET(get(), context()), await GET(get(), context())]) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
