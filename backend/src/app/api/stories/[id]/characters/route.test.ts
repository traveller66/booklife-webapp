import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { CharacterError } from '@/server/features/characters/characters.errors';
import type { Character } from '@/server/features/characters/characters.repository';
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
const character: Character = {
  id: '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f',
  storyId: STORY,
  storyTitle: 'Mist',
  name: 'Wren',
  role: 'protagonist',
  traits: '',
  backstory: '',
  arc: '',
  notes: '',
  tagline: '',
  appearance: '',
  voice: '',
  wants: '',
  fears: '',
  wound: '',
  secret: '',
  createdAt: '2026-10-04T09:00:00.000Z',
  updatedAt: '2026-10-04T09:00:00.000Z',
};

const context = (id = STORY) => ({ params: Promise.resolve({ id }) });
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const get = () => new NextRequest(`http://localhost:8457/api/stories/${STORY}/characters`);
const post = (body: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(`http://localhost:8457/api/stories/${STORY}/characters`, {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/stories/:id/characters', () => {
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
    it('lists the cast of the story for the current account', async () => {
      service.list.mockResolvedValue([character]);
      const response = await GET(get(), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ characters: [character] });
      expect(service.list).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, STORY);
    });

    it('answers 404 when the story is not this account’s', async () => {
      service.list.mockRejectedValue(new CharacterError('not_found', 'No such story.'));
      const response = await GET(get(), context('not-an-id'));
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'No such story.' });
      expect(service.list).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, 'not-an-id');
    });

    it('answers 500 with the fallback on a surprise, and logs the real error', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.list.mockRejectedValue(new Error('boom'));
      const response = await GET(get(), context());
      expect(response.status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not read the cast.', expect.any(Error));
    });
  });

  describe('POST', () => {
    it('creates and answers 201 with the character’s own address', async () => {
      service.create.mockResolvedValue(character);
      const response = await POST(post({ name: 'Wren', role: 'protagonist' }), context());
      expect(response.status).toBe(201);
      expect(response.headers.get('location')).toBe(`/api/characters/${character.id}`);
      expect(await response.json()).toEqual({ character });
      expect(service.create).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, STORY, {
        name: 'Wren',
        role: 'protagonist',
      });
    });

    it('runs the write guards first, without touching the service', async () => {
      expect((await POST(post({ name: 'W' }, { 'sec-fetch-site': 'cross-site' }), context())).status).toBe(
        403,
      );
      expect(
        (
          await POST(
            post({ name: 'W' }, { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' }),
            context(),
          )
        ).status,
      ).toBe(415);
      expect((await POST(post('{'), context())).status).toBe(400);
      expect(service.create).not.toHaveBeenCalled();
    });

    it('answers 400 with the issues when the body is wrong', async () => {
      const issues = [{ path: 'name', message: 'A character needs a name.' }];
      service.create.mockRejectedValue(
        new CharacterError('invalid', 'That character cannot be saved as it is.', issues),
      );
      const response = await POST(post({ name: '' }), context());
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'That character cannot be saved as it is.', issues });
    });

    it('answers 404 when the story is not this account’s', async () => {
      service.create.mockRejectedValue(new CharacterError('not_found', 'No such story.'));
      const response = await POST(post({ name: 'W' }), context());
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'No such story.' });
    });

    it('answers 500 with the fallback on a surprise', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      service.create.mockRejectedValue(new Error('boom'));
      expect((await POST(post({ name: 'W' }), context())).status).toBe(500);
    });
  });

  it('carries every security header on every answer', async () => {
    service.list.mockResolvedValue([]);
    service.create.mockResolvedValue(character);
    const responses = [
      await GET(get(), context()),
      await POST(post({ name: 'W' }), context()),
      await POST(post({ name: 'W' }, { 'sec-fetch-site': 'cross-site' }), context()),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
