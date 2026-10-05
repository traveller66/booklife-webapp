import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { AccountError } from '@/server/features/accounts/accounts.errors';
import type { Account } from '@/server/features/accounts/accounts.repository';
import type { AccountsService } from '@/server/features/accounts/accounts.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  get: vi.fn<AccountsService['get']>(),
  update: vi.fn<AccountsService['update']>(),
};
vi.mock('@/server/features/accounts/accounts.service', () => ({ accountsService: () => service }));

import { dynamic, GET, PATCH, runtime } from './route';

/** A GET of the route, as the site sends it. */
const reading = () => new NextRequest('http://localhost:8457/api/account');

const account: Account = {
  id: LOCAL_ACCOUNT_ID,
  displayName: 'Local writer',
  timeZone: 'UTC',
  email: 'writer@example.com',
  isOwner: true,
  createdAt: '2026-10-03T20:00:00.000Z',
  updatedAt: '2026-10-03T20:00:00.000Z',
};

const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const url = 'http://localhost:8457/api/account';
const patch = (body: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(url, {
    method: 'PATCH',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/account', () => {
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
    it('returns the current account', async () => {
      service.get.mockResolvedValue(account);
      const response = await GET(reading());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ account });
      expect(service.get).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID);
    });

    it('answers 404 when the account is not there, and 500 on a surprise', async () => {
      service.get.mockRejectedValueOnce(new AccountError('not_found', 'No such account.'));
      expect((await GET(reading())).status).toBe(404);
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.get.mockRejectedValueOnce(new Error('boom'));
      expect((await GET(reading())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not read the account.', expect.any(Error));
    });
  });

  describe('PATCH', () => {
    it('saves the name and answers 200 with the account', async () => {
      service.update.mockResolvedValue({ ...account, displayName: 'Natahlia' });
      const response = await PATCH(patch({ displayName: 'Natahlia' }));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ account: { ...account, displayName: 'Natahlia' } });
      expect(service.update).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, { displayName: 'Natahlia' });
    });

    it('saves the time zone the website sends', async () => {
      service.update.mockResolvedValue({ ...account, timeZone: 'Europe/London' });
      const response = await PATCH(patch({ timeZone: 'Europe/London' }));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ account: { ...account, timeZone: 'Europe/London' } });
      expect(service.update).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, { timeZone: 'Europe/London' });
    });

    it('runs the write guards first, without touching the service', async () => {
      expect((await PATCH(patch({ displayName: 'N' }, { 'sec-fetch-site': 'cross-site' }))).status).toBe(403);
      expect(
        (
          await PATCH(
            patch({ displayName: 'N' }, { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' }),
          )
        ).status,
      ).toBe(415);
      expect((await PATCH(patch('{'))).status).toBe(400);
      expect(service.update).not.toHaveBeenCalled();
    });

    it('answers 400 with the issues when the name is wrong', async () => {
      const issues = [{ path: 'displayName', message: 'A name needs at least one letter.' }];
      service.update.mockRejectedValue(
        new AccountError('invalid', 'That name cannot be saved as it is.', issues),
      );
      const response = await PATCH(patch({ displayName: '' }));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'That name cannot be saved as it is.', issues });
    });

    it('answers 500 with the fallback on a surprise, and logs the real error', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.update.mockRejectedValue(new Error('boom'));
      expect((await PATCH(patch({ displayName: 'N' }))).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not save the name.', expect.any(Error));
    });
  });

  it('carries every security header on every answer', async () => {
    service.get.mockResolvedValue(account);
    service.update.mockResolvedValue(account);
    const responses = [
      await GET(reading()),
      await PATCH(patch({ displayName: 'N' })),
      await PATCH(patch({ displayName: 'N' }, { 'sec-fetch-site': 'cross-site' })),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
