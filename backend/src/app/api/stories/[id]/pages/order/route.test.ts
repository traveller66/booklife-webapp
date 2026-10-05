import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { ArtError } from '@/server/features/art/art.errors';
import type { ArtSummary } from '@/server/features/art/art.repository';
import type { ArtService } from '@/server/features/art/art.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = { reorderPages: vi.fn<ArtService['reorderPages']>() };
vi.mock('@/server/features/art/art.service', () => ({ artService: () => service }));

import { dynamic, PUT, runtime } from './route';

const STORY = '8b5e4d2f-3a4c-4d6e-9f0a-1b2c3d4e5f6a';
const PAGE = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const page: ArtSummary = {
  id: PAGE,
  storyId: STORY,
  storyTitle: 'The Lighthouse',
  characterId: null,
  characterName: null,
  kind: 'page',
  title: 'Page one',
  altText: '',
  mimeType: 'image/webp',
  width: 800,
  height: 600,
  byteSize: 1000,
  pagePosition: 1,
  createdAt: '2026-10-05T09:00:00.000Z',
  updatedAt: '2026-10-05T09:00:00.000Z',
};

const context = (id = STORY) => ({ params: Promise.resolve({ id }) });
const put = (
  body: unknown,
  headers: Record<string, string> = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
) =>
  new NextRequest(`http://localhost:8457/api/stories/${STORY}/pages/order`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(body),
  });

describe('/api/stories/:id/pages/order', () => {
  beforeEach(() => {
    service.reorderPages.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('never caches and runs on Node', () => {
    expect(dynamic).toBe('force-dynamic');
    expect(runtime).toBe('nodejs');
  });

  it('puts the pages in the order given and answers them', async () => {
    service.reorderPages.mockResolvedValue([page]);
    const response = await PUT(put({ order: [PAGE] }), context());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ pages: [page] });
    expect(service.reorderPages).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, STORY, { order: [PAGE] });
  });

  it('runs the write guards first', async () => {
    expect((await PUT(put({ order: [PAGE] }, { 'sec-fetch-site': 'cross-site' }), context())).status).toBe(
      403,
    );
    expect((await PUT(put({ order: [PAGE] }, { 'sec-fetch-site': 'same-origin' }), context())).status).toBe(
      415,
    );
    expect(service.reorderPages).not.toHaveBeenCalled();
  });

  it('answers 400 for a wrong order and 404 for no such story, with every security header', async () => {
    service.reorderPages.mockRejectedValueOnce(
      new ArtError('invalid', 'The order must name every page.', [{ path: 'order', message: 'x' }]),
    );
    const wrong = await PUT(put({ order: [PAGE] }), context());
    expect(wrong.status).toBe(400);
    service.reorderPages.mockRejectedValueOnce(new ArtError('not_found', 'No such story.'));
    const missing = await PUT(put({ order: [PAGE] }), context('nope'));
    expect(missing.status).toBe(404);
    for (const response of [wrong, missing]) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
