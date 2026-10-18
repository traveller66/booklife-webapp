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

import { DELETE, dynamic, GET, PATCH, runtime } from './route';

const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const character: Character = {
  id: ID,
  storyId: '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f',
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

const context = (id = ID) => ({ params: Promise.resolve({ id }) });
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const request = (method: string, body?: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(`http://localhost:8457/api/characters/${ID}`, {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/characters/:id', () => {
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
    it('returns the character', async () => {
      service.get.mockResolvedValue(character);
      const response = await GET(request('GET'), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ character });
      expect(service.get).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID);
    });

    it('answers 404 when there is no such character', async () => {
      service.get.mockRejectedValue(new CharacterError('not_found', 'No such character.'));
      const response = await GET(request('GET'), context('not-an-id'));
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'No such character.' });
    });

    it('answers 500 with the fallback on a surprise', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.get.mockRejectedValue(new Error('boom'));
      expect((await GET(request('GET'), context())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not read the character.', expect.any(Error));
    });
  });

  describe('PATCH', () => {
    it('applies the change', async () => {
      const renamed = { ...character, name: 'Wren of the Glade' };
      service.update.mockResolvedValue(renamed);
      const response = await PATCH(request('PATCH', { name: 'Wren of the Glade' }), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ character: renamed });
      expect(service.update).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID, { name: 'Wren of the Glade' });
    });

    it('runs the write guards first', async () => {
      expect(
        (await PATCH(request('PATCH', { name: 'W' }, { 'sec-fetch-site': 'cross-site' }), context())).status,
      ).toBe(403);
      expect(
        (
          await PATCH(
            request(
              'PATCH',
              { name: 'W' },
              { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' },
            ),
            context(),
          )
        ).status,
      ).toBe(415);
      expect((await PATCH(request('PATCH', '{'), context())).status).toBe(400);
      expect(service.update).not.toHaveBeenCalled();
    });

    it('answers 400 with issues, or 404', async () => {
      service.update.mockRejectedValue(
        new CharacterError('invalid', 'Nothing to change.', [{ path: '', message: 'Nothing to change.' }]),
      );
      const invalid = await PATCH(request('PATCH', {}), context());
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toEqual({
        error: 'Nothing to change.',
        issues: [{ path: '', message: 'Nothing to change.' }],
      });
      service.update.mockRejectedValue(new CharacterError('not_found', 'No such character.'));
      expect((await PATCH(request('PATCH', { name: 'W' }), context())).status).toBe(404);
    });

    it('answers 400 on storyId when a move is refused: the story is not on the shelf, or they are still in theirs', async () => {
      const shelf = [{ path: 'storyId', message: 'That story is not on your shelf.' }];
      service.update.mockRejectedValue(
        new CharacterError('story_not_found', 'That story is not on your shelf.', shelf),
      );
      const noStory = await PATCH(request('PATCH', { storyId: ID }), context());
      expect(noStory.status).toBe(400);
      expect(await noStory.json()).toEqual({ error: 'That story is not on your shelf.', issues: shelf });

      const held = [
        { path: 'storyId', message: 'A scene is told from their point of view. Change that scene first.' },
      ];
      service.update.mockRejectedValue(
        new CharacterError('in_story', 'They are still part of their story.', held),
      );
      const inStory = await PATCH(request('PATCH', { storyId: null }), context());
      expect(inStory.status).toBe(400);
      expect(await inStory.json()).toEqual({ error: 'They are still part of their story.', issues: held });
      expect(service.update).toHaveBeenLastCalledWith(LOCAL_ACCOUNT_ID, ID, { storyId: null });
    });

    it('answers 500 with the fallback on a surprise', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      service.update.mockRejectedValue(new Error('boom'));
      expect((await PATCH(request('PATCH', { name: 'W' }), context())).status).toBe(500);
    });
  });

  describe('DELETE', () => {
    it('deletes and answers 204 with no body', async () => {
      service.remove.mockResolvedValue(undefined);
      const response = await DELETE(
        request('DELETE', undefined, { 'sec-fetch-site': 'same-origin' }),
        context(),
      );
      expect(response.status).toBe(204);
      expect(await response.text()).toBe('');
      expect(service.remove).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID);
    });

    it('refuses a stranger without touching the service', async () => {
      const response = await DELETE(
        request('DELETE', undefined, { 'sec-fetch-site': 'cross-site' }),
        context(),
      );
      expect(response.status).toBe(403);
      expect(service.remove).not.toHaveBeenCalled();
    });

    it('answers 404 when there was nothing to delete, and 500 on a surprise', async () => {
      service.remove.mockRejectedValue(new CharacterError('not_found', 'No such character.'));
      expect((await DELETE(request('DELETE', undefined, {}), context())).status).toBe(404);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      service.remove.mockRejectedValue(new Error('boom'));
      expect((await DELETE(request('DELETE', undefined, {}), context())).status).toBe(500);
    });
  });

  it('carries every security header on every answer', async () => {
    service.get.mockResolvedValue(character);
    service.update.mockRejectedValue(new CharacterError('not_found', 'No such character.'));
    service.remove.mockResolvedValue(undefined);
    const responses = [
      await GET(request('GET'), context()),
      await PATCH(request('PATCH', { name: 'W' }), context()),
      await DELETE(request('DELETE', undefined, {}), context()),
      await DELETE(request('DELETE', undefined, { 'sec-fetch-site': 'cross-site' }), context()),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
