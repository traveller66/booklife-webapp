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

import { dynamic, GET, runtime } from './route';

const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const beat: StoryBeat = {
  id: '9c8b7a6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d',
  storyId: STORY,
  beat: 'catalyst',
  note: 'The cyclone.',
  sceneId: null,
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};

const context = (id = STORY) => ({ params: Promise.resolve({ id }) });
const get = () => new NextRequest(`http://localhost:8457/api/stories/${STORY}/beats`);

describe('/api/stories/:id/beats', () => {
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

  it('lists the beats of the story for the current account', async () => {
    service.list.mockResolvedValue([beat]);
    const response = await GET(get(), context());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ beats: [beat] });
    expect(service.list).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, STORY);
  });

  it('answers 404 when the story is not this account’s', async () => {
    service.list.mockRejectedValue(new BeatError('not_found', 'No such story.'));
    const response = await GET(get(), context('not-an-id'));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'No such story.' });
  });

  it('answers 500 with the fallback on a surprise, and logs the real error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    service.list.mockRejectedValue(new Error('boom'));
    expect((await GET(get(), context())).status).toBe(500);
    expect(log).toHaveBeenCalledWith('Could not read the beat sheet.', expect.any(Error));
  });

  it('carries every security header on every answer', async () => {
    service.list.mockResolvedValueOnce([]).mockRejectedValueOnce(new BeatError('not_found', 'No.'));
    for (const response of [await GET(get(), context()), await GET(get(), context())]) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
