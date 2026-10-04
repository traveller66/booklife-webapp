import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { BeatError } from '@/server/features/beats/beats.errors';
import type { StoryBeat } from '@/server/features/beats/beats.repository';
import type { BeatsService } from '@/server/features/beats/beats.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  list: vi.fn<BeatsService['list']>(),
  save: vi.fn<BeatsService['save']>(),
  remove: vi.fn<BeatsService['remove']>(),
};
vi.mock('@/server/features/beats/beats.service', () => ({ beatsService: () => service }));

import { DELETE, dynamic, PUT, runtime } from './route';

const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const SCENE = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const beat: StoryBeat = {
  id: '9c8b7a6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d',
  storyId: STORY,
  beat: 'catalyst',
  note: 'The cyclone.',
  sceneId: null,
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};

const context = (id = STORY, key = 'catalyst') => ({ params: Promise.resolve({ id, beat: key }) });
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const url = `http://localhost:8457/api/stories/${STORY}/beats/catalyst`;
const put = (body: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(url, {
    method: 'PUT',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const del = (headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }) =>
  new NextRequest(url, { method: 'DELETE', headers });

describe('/api/stories/:id/beats/:beat', () => {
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

  describe('PUT', () => {
    it('saves and answers 200 with the beat', async () => {
      service.save.mockResolvedValue(beat);
      const response = await PUT(put({ note: 'The cyclone.' }), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ beat });
      expect(service.save).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, STORY, 'catalyst', {
        note: 'The cyclone.',
      });
    });

    it('runs the write guards first, without touching the service', async () => {
      expect((await PUT(put({ note: 'x' }, { 'sec-fetch-site': 'cross-site' }), context())).status).toBe(403);
      expect(
        (
          await PUT(
            put({ note: 'x' }, { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' }),
            context(),
          )
        ).status,
      ).toBe(415);
      expect((await PUT(put('{'), context())).status).toBe(400);
      expect(service.save).not.toHaveBeenCalled();
    });

    it('answers 400 with the issues for a bad body or a scene not in this story', async () => {
      const issues = [{ path: '', message: 'Nothing to save.' }];
      service.save.mockRejectedValueOnce(
        new BeatError('invalid', 'That beat cannot be saved as it is.', issues),
      );
      const empty = await PUT(put({}), context());
      expect(empty.status).toBe(400);
      expect(await empty.json()).toEqual({ error: 'That beat cannot be saved as it is.', issues });
      const scene = [{ path: 'sceneId', message: 'That scene is not in this story.' }];
      service.save.mockRejectedValueOnce(
        new BeatError('scene_not_found', 'That scene is not in this story.', scene),
      );
      const refused = await PUT(put({ sceneId: SCENE }), context());
      expect(refused.status).toBe(400);
      expect(await refused.json()).toEqual({ error: 'That scene is not in this story.', issues: scene });
    });

    it('answers 404 for no such story or beat', async () => {
      service.save.mockRejectedValueOnce(new BeatError('not_found', 'No such story.'));
      expect((await PUT(put({ note: 'x' }), context())).status).toBe(404);
      service.save.mockRejectedValueOnce(new BeatError('not_found', 'No such beat.'));
      const response = await PUT(put({ note: 'x' }), context(STORY, 'inciting_incident'));
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'No such beat.' });
      expect(service.save).toHaveBeenLastCalledWith(LOCAL_ACCOUNT_ID, STORY, 'inciting_incident', {
        note: 'x',
      });
    });

    it('answers 500 with the fallback on a surprise, and logs the real error', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.save.mockRejectedValue(new Error('boom'));
      expect((await PUT(put({ note: 'x' }), context())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not save the beat.', expect.any(Error));
    });
  });

  describe('DELETE', () => {
    it('clears and answers 204 with no body', async () => {
      service.remove.mockResolvedValue(undefined);
      const response = await DELETE(del(), context());
      expect(response.status).toBe(204);
      expect(await response.text()).toBe('');
      expect(service.remove).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, STORY, 'catalyst');
    });

    it('refuses a stranger before touching the service', async () => {
      expect((await DELETE(del({ 'sec-fetch-site': 'cross-site' }), context())).status).toBe(403);
      expect(service.remove).not.toHaveBeenCalled();
    });

    it('answers 404 for no such beat, and 500 on a surprise', async () => {
      service.remove.mockRejectedValueOnce(new BeatError('not_found', 'No such beat.'));
      expect((await DELETE(del(), context())).status).toBe(404);
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.remove.mockRejectedValueOnce(new Error('boom'));
      expect((await DELETE(del(), context())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not clear the beat.', expect.any(Error));
    });
  });

  it('carries every security header on every answer', async () => {
    service.save.mockResolvedValue(beat);
    service.remove.mockResolvedValue(undefined);
    const responses = [
      await PUT(put({ note: 'x' }), context()),
      await PUT(put({ note: 'x' }, { 'sec-fetch-site': 'cross-site' }), context()),
      await DELETE(del(), context()),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
