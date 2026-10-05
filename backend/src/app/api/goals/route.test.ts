import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import type { Goals } from '@/server/features/goals/goals.days';
import { GoalError } from '@/server/features/goals/goals.errors';
import type { GoalsService } from '@/server/features/goals/goals.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  get: vi.fn<GoalsService['get']>(),
  update: vi.fn<GoalsService['update']>(),
};
vi.mock('@/server/features/goals/goals.service', () => ({ goalsService: () => service }));

import { dynamic, GET, PATCH, runtime } from './route';

/** A GET of the route, as the site sends it. */
const reading = () => new NextRequest('http://localhost:8457/api/goals');

const goals: Goals = {
  today: '2026-10-07',
  timeZone: 'Europe/London',
  dailyTarget: 500,
  weeklyTarget: 3000,
  todayWords: 300,
  weekStart: '2026-10-05',
  weekWords: 1000,
  streak: 2,
  days: [{ day: '2026-10-07', words: 300 }],
};

const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const url = 'http://localhost:8457/api/goals';
const patch = (body: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(url, {
    method: 'PATCH',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/goals', () => {
  beforeEach(() => {
    for (const fn of Object.values(service)) fn.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('never caches and runs on Node', () => {
    expect(dynamic).toBe('force-dynamic');
    expect(runtime).toBe('nodejs');
  });

  describe('GET', () => {
    it('returns the current account’s goals', async () => {
      service.get.mockResolvedValue(goals);
      const response = await GET(reading());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ goals });
      expect(service.get).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID);
    });

    it('answers 404 when the account is not there, and 500 on a surprise', async () => {
      service.get.mockRejectedValueOnce(new GoalError('not_found', 'No such account.'));
      expect((await GET(reading())).status).toBe(404);
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.get.mockRejectedValueOnce(new Error('boom'));
      expect((await GET(reading())).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not read the goals.', expect.any(Error));
    });

    it('tells a stranger nothing about the inside when it fails in production', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      vi.spyOn(console, 'error').mockImplementation(() => {});
      service.get.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:5432 password=hunter2'));
      const body = await (await GET(reading())).json();
      expect(body).toEqual({ error: 'Could not read the goals.' });
    });
  });

  describe('PATCH', () => {
    it('saves the targets and answers 200 with the goals', async () => {
      service.update.mockResolvedValue({ ...goals, dailyTarget: 750 });
      const response = await PATCH(patch({ dailyTarget: 750 }));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ goals: { ...goals, dailyTarget: 750 } });
      expect(service.update).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, { dailyTarget: 750 });
    });

    it('runs the write guards first, without touching the service', async () => {
      expect((await PATCH(patch({ dailyTarget: 1 }, { 'sec-fetch-site': 'cross-site' }))).status).toBe(403);
      expect(
        (
          await PATCH(
            patch({ dailyTarget: 1 }, { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' }),
          )
        ).status,
      ).toBe(415);
      expect((await PATCH(patch('{'))).status).toBe(400);
      expect((await PATCH(patch(JSON.stringify({ dailyTarget: 1, pad: 'x'.repeat(300_000) })))).status).toBe(
        400,
      );
      expect(service.update).not.toHaveBeenCalled();
    });

    it('answers 400 with the issues when a target is wrong', async () => {
      const issues = [{ path: 'dailyTarget', message: 'A daily target is at least one word.' }];
      service.update.mockRejectedValue(
        new GoalError('invalid', 'Those targets cannot be saved as they are.', issues),
      );
      const response = await PATCH(patch({ dailyTarget: 0 }));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'Those targets cannot be saved as they are.', issues });
    });

    it('answers 500 with the fallback on a surprise, and logs the real error', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.update.mockRejectedValue(new Error('boom'));
      expect((await PATCH(patch({ dailyTarget: 1 }))).status).toBe(500);
      expect(log).toHaveBeenCalledWith('Could not save the targets.', expect.any(Error));
    });
  });

  it('carries every security header on every answer', async () => {
    service.get.mockResolvedValue(goals);
    service.update.mockResolvedValue(goals);
    const responses = [
      await GET(reading()),
      await PATCH(patch({ dailyTarget: 1 })),
      await PATCH(patch({ dailyTarget: 1 }, { 'sec-fetch-site': 'cross-site' })),
    ];
    for (const response of responses) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
