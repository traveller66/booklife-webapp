import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { RelationshipError } from '@/server/features/relationships/relationships.errors';
import type { Relationship } from '@/server/features/relationships/relationships.repository';
import type { RelationshipsService } from '@/server/features/relationships/relationships.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  list: vi.fn<RelationshipsService['list']>(),
  get: vi.fn<RelationshipsService['get']>(),
  create: vi.fn<RelationshipsService['create']>(),
  update: vi.fn<RelationshipsService['update']>(),
  remove: vi.fn<RelationshipsService['remove']>(),
};
vi.mock('@/server/features/relationships/relationships.service', () => ({
  relationshipsService: () => service,
}));

import { DELETE, dynamic, GET, PATCH, runtime } from './route';

const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const relationship: Relationship = {
  id: ID,
  storyId: '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f',
  characterA: { id: '1a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f', name: 'Ash' },
  characterB: { id: '2b4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f', name: 'Wren' },
  kind: 'rival',
  note: '',
  createdAt: '2026-10-04T18:00:00.000Z',
  updatedAt: '2026-10-04T18:00:00.000Z',
};

const context = (id = ID) => ({ params: Promise.resolve({ id }) });
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const request = (method: string, body?: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(`http://localhost:8457/api/relationships/${ID}`, {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/relationships/:id', () => {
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
    it('returns the relationship, 404 when there is none, 500 on a surprise', async () => {
      service.get.mockResolvedValue(relationship);
      const response = await GET(request('GET'), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ relationship });
      expect(service.get).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID);
      service.get.mockRejectedValue(new RelationshipError('not_found', 'No such relationship.'));
      const missing = await GET(request('GET'), context('nope'));
      expect(missing.status).toBe(404);
      expect(await missing.json()).toEqual({ error: 'No such relationship.' });
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.get.mockRejectedValue(new Error('boom'));
      expect((await GET(request('GET'), context())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not read the relationship.', expect.any(Error));
    });
  });

  describe('PATCH', () => {
    it('applies the change', async () => {
      const kinder = { ...relationship, kind: 'friend' as const };
      service.update.mockResolvedValue(kinder);
      const response = await PATCH(request('PATCH', { kind: 'friend' }), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ relationship: kinder });
      expect(service.update).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID, { kind: 'friend' });
    });

    it('runs the write guards first', async () => {
      expect(
        (await PATCH(request('PATCH', { kind: 'ally' }, { 'sec-fetch-site': 'cross-site' }), context()))
          .status,
      ).toBe(403);
      expect(
        (
          await PATCH(
            request(
              'PATCH',
              { kind: 'ally' },
              { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' },
            ),
            context(),
          )
        ).status,
      ).toBe(415);
      expect((await PATCH(request('PATCH', '{'), context())).status).toBe(400);
      expect(service.update).not.toHaveBeenCalled();
    });

    it('answers 400 with issues, 404, or 500', async () => {
      service.update.mockRejectedValue(
        new RelationshipError('invalid', 'Nothing to change.', [{ path: '', message: 'Nothing to change.' }]),
      );
      const invalid = await PATCH(request('PATCH', {}), context());
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toEqual({
        error: 'Nothing to change.',
        issues: [{ path: '', message: 'Nothing to change.' }],
      });
      service.update.mockRejectedValue(new RelationshipError('not_found', 'No such relationship.'));
      expect((await PATCH(request('PATCH', { kind: 'ally' }), context())).status).toBe(404);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      service.update.mockRejectedValue(new Error('boom'));
      expect((await PATCH(request('PATCH', { kind: 'ally' }), context())).status).toBe(500);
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
      service.remove.mockRejectedValue(new RelationshipError('not_found', 'No such relationship.'));
      expect((await DELETE(request('DELETE', undefined, {}), context())).status).toBe(404);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      service.remove.mockRejectedValue(new Error('boom'));
      expect((await DELETE(request('DELETE', undefined, {}), context())).status).toBe(500);
    });
  });

  it('carries every security header on every answer', async () => {
    service.get.mockResolvedValue(relationship);
    service.update.mockRejectedValue(new RelationshipError('not_found', 'No such relationship.'));
    service.remove.mockResolvedValue(undefined);
    const responses = [
      await GET(request('GET'), context()),
      await PATCH(request('PATCH', { kind: 'ally' }), context()),
      await DELETE(request('DELETE', undefined, {}), context()),
      await DELETE(request('DELETE', undefined, { 'sec-fetch-site': 'cross-site' }), context()),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
