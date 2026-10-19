import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { CharacterError } from '@/server/features/characters/characters.errors';
import type { Character, CharacterSummary } from '@/server/features/characters/characters.repository';
import type { CharactersService } from '@/server/features/characters/characters.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  list: vi.fn<CharactersService['list']>(),
  listAll: vi.fn<CharactersService['listAll']>(),
  get: vi.fn<CharactersService['get']>(),
  create: vi.fn<CharactersService['create']>(),
  createAnywhere: vi.fn<CharactersService['createAnywhere']>(),
  update: vi.fn<CharactersService['update']>(),
  remove: vi.fn<CharactersService['remove']>(),
};
vi.mock('@/server/features/characters/characters.service', () => ({ charactersService: () => service }));

import { dynamic, GET, POST, runtime } from './route';

const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const sketch: Character = {
  id: ID,
  storyId: null,
  storyTitle: null,
  name: 'Someone',
  role: 'supporting',
  traits: '',
  backstory: '',
  arc: '',
  notes: '',
  tagline: 'A keeper of gulls.',
  appearance: '',
  voice: '',
  wants: '',
  fears: '',
  wound: '',
  secret: '',
  createdAt: '2026-10-18T09:00:00.000Z',
  updatedAt: '2026-10-18T09:00:00.000Z',
};
const summary: CharacterSummary = {
  id: ID,
  storyId: STORY,
  storyTitle: 'Mist',
  storyArchived: false,
  name: 'Wren',
  role: 'protagonist',
  tagline: '',
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};

const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const get = () => new NextRequest('http://localhost:8457/api/characters');
const post = (body: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest('http://localhost:8457/api/characters', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/characters', () => {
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
    it('lists everyone the account has', async () => {
      service.listAll.mockResolvedValue([summary]);
      const response = await GET(get());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ characters: [summary] });
      expect(service.listAll).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID);
    });

    it('answers 500 with the fallback on a surprise, and logs the real error', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.listAll.mockRejectedValue(new Error('boom'));
      const response = await GET(get());
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'boom' });
      expect(log).toHaveBeenCalledWith('Could not read the characters.', expect.any(Error));
    });
  });

  describe('POST', () => {
    it('creates and answers 201 with the character’s own address', async () => {
      service.createAnywhere.mockResolvedValue(sketch);
      const response = await POST(post({ name: 'Someone', tagline: 'A keeper of gulls.' }));
      expect(response.status).toBe(201);
      expect(response.headers.get('location')).toBe(`/api/characters/${ID}`);
      expect(await response.json()).toEqual({ character: sketch });
      expect(service.createAnywhere).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, {
        name: 'Someone',
        tagline: 'A keeper of gulls.',
      });
    });

    it('hands the story on when the body names one', async () => {
      service.createAnywhere.mockResolvedValue({ ...sketch, storyId: STORY, storyTitle: 'Mist' });
      await POST(post({ name: 'Wren', storyId: STORY }));
      expect(service.createAnywhere).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, { name: 'Wren', storyId: STORY });
    });

    it('runs the write guards first, without touching the service', async () => {
      expect((await POST(post({ name: 'W' }, { 'sec-fetch-site': 'cross-site' }))).status).toBe(403);
      expect(
        (await POST(post({ name: 'W' }, { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' })))
          .status,
      ).toBe(415);
      expect((await POST(post('{'))).status).toBe(400);
      expect(service.createAnywhere).not.toHaveBeenCalled();
    });

    it('answers 400 with the issues when the body is wrong, or the story is not on the shelf', async () => {
      const issues = [{ path: 'name', message: 'A character needs a name.' }];
      service.createAnywhere.mockRejectedValue(
        new CharacterError('invalid', 'That character cannot be saved as it is.', issues),
      );
      const invalid = await POST(post({ name: '' }));
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toEqual({ error: 'That character cannot be saved as it is.', issues });

      const shelf = [{ path: 'storyId', message: 'That story is not on your shelf.' }];
      service.createAnywhere.mockRejectedValue(
        new CharacterError('story_not_found', 'That story is not on your shelf.', shelf),
      );
      const noStory = await POST(post({ name: 'W', storyId: STORY }));
      expect(noStory.status).toBe(400);
      expect(await noStory.json()).toEqual({ error: 'That story is not on your shelf.', issues: shelf });
    });

    it('answers 500 with the fallback on a surprise', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      service.createAnywhere.mockRejectedValue(new Error('boom'));
      expect((await POST(post({ name: 'W' }))).status).toBe(500);
    });
  });

  it('carries every security header on every answer', async () => {
    service.listAll.mockResolvedValue([]);
    service.createAnywhere.mockResolvedValue(sketch);
    const responses = [
      await GET(get()),
      await POST(post({ name: 'W' })),
      await POST(post({ name: 'W' }, { 'sec-fetch-site': 'cross-site' })),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
