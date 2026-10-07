import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { SceneError } from '@/server/features/scenes/scenes.errors';
import type { Scene } from '@/server/features/scenes/scenes.repository';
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

import { dynamic, POST, runtime } from './route';

const CHAPTER = '9c8b7a6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d';
const scene: Scene = {
  id: '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f',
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
  body: '',
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};

const context = (id = CHAPTER) => ({ params: Promise.resolve({ id }) });
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const post = (body: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(`http://localhost:8457/api/chapters/${CHAPTER}/scenes`, {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/chapters/:id/scenes', () => {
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

  it('creates and answers 201 with the scene’s own address', async () => {
    service.create.mockResolvedValue(scene);
    const response = await POST(post({ title: 'The lane' }), context());
    expect(response.status).toBe(201);
    expect(response.headers.get('location')).toBe(`/api/scenes/${scene.id}`);
    expect(await response.json()).toEqual({ scene });
    expect(service.create).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, CHAPTER, { title: 'The lane' });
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

  it('answers 400 with the issues when the body is wrong, or the character is not in this story', async () => {
    const issues = [{ path: 'tension', message: 'Tension is a whole number from 1 to 5.' }];
    service.create.mockRejectedValueOnce(
      new SceneError('invalid', 'That scene cannot be saved as it is.', issues),
    );
    const invalid = await POST(post({ tension: 9 }), context());
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: 'That scene cannot be saved as it is.', issues });
    const pov = [{ path: 'povCharacterId', message: 'That character is not in this story.' }];
    service.create.mockRejectedValueOnce(
      new SceneError('character_not_found', 'That character is not in this story.', pov),
    );
    const refused = await POST(post({ povCharacterId: CHAPTER }), context());
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: 'That character is not in this story.', issues: pov });
  });

  it('answers 404 when the chapter is not this account’s', async () => {
    service.create.mockRejectedValue(new SceneError('not_found', 'No such chapter.'));
    const response = await POST(post({}), context());
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'No such chapter.' });
  });

  it('answers 500 with the fallback on a surprise, and logs the real error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    service.create.mockRejectedValue(new Error('boom'));
    expect((await POST(post({}), context())).status).toBe(500);
    expect(log).toHaveBeenCalledWith('Could not save the scene.', expect.any(Error));
  });

  it('carries every security header on every answer', async () => {
    service.create.mockResolvedValue(scene);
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
