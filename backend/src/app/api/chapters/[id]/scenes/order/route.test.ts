import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { SceneError } from '@/server/features/scenes/scenes.errors';
import type { SceneSummary } from '@/server/features/scenes/scenes.repository';
import type { ScenesService } from '@/server/features/scenes/scenes.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  get: vi.fn<ScenesService['get']>(),
  create: vi.fn<ScenesService['create']>(),
  update: vi.fn<ScenesService['update']>(),
  remove: vi.fn<ScenesService['remove']>(),
  reorder: vi.fn<ScenesService['reorder']>(),
};
vi.mock('@/server/features/scenes/scenes.service', () => ({ scenesService: () => service }));

import { dynamic, PUT, runtime } from './route';

const CHAPTER = '9c8b7a6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d';
const A = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const B = '1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a';
const scenes: SceneSummary[] = [
  {
    id: B,
    storyId: '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f',
    chapterId: CHAPTER,
    position: 1,
    title: '',
    summary: '',
    goal: '',
    location: '',
    povCharacterId: null,
    tension: null,
    status: null,
    wordCount: 0,
    createdAt: '2026-10-04T09:00:00.000Z',
    updatedAt: '2026-10-04T09:00:00.000Z',
  },
];

const context = (id = CHAPTER) => ({ params: Promise.resolve({ id }) });
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const put = (body: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(`http://localhost:8457/api/chapters/${CHAPTER}/scenes/order`, {
    method: 'PUT',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/chapters/:id/scenes/order', () => {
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

  it('reorders and answers 200 with the scenes in their new order', async () => {
    service.reorder.mockResolvedValue(scenes);
    const response = await PUT(put({ order: [B, A] }), context());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ scenes });
    expect(service.reorder).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, CHAPTER, { order: [B, A] });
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

  it('answers 400 with the issues when the list is not exactly the chapter’s scenes', async () => {
    const issues = [
      { path: 'order', message: 'The order must name every scene of this chapter exactly once.' },
    ];
    service.reorder.mockRejectedValue(
      new SceneError('invalid', 'The order must name every scene of this chapter exactly once.', issues),
    );
    const response = await PUT(put({ order: [A] }), context());
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'The order must name every scene of this chapter exactly once.',
      issues,
    });
  });

  it('answers 404 when the chapter is not this account’s', async () => {
    service.reorder.mockRejectedValue(new SceneError('not_found', 'No such chapter.'));
    const response = await PUT(put({ order: [A] }), context());
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'No such chapter.' });
  });

  it('answers 500 with the fallback on a surprise, and logs the real error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    service.reorder.mockRejectedValue(new Error('boom'));
    expect((await PUT(put({ order: [A] }), context())).status).toBe(500);
    expect(log).toHaveBeenCalledWith('Could not reorder the scenes.', expect.any(Error));
  });

  it('carries every security header on every answer', async () => {
    service.reorder.mockResolvedValue(scenes);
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
