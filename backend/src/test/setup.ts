/* eslint-disable security/detect-object-injection -- the keys are the literal MANAGED list below, never input */
import { afterEach, beforeEach, vi } from 'vitest';
import { resetEnvCache } from '@/server/config/env';

/**
 * Every test starts from a clean, known environment: no cached settings,
 * and no settings leaking in from a developer's shell or .env.local.
 */
const MANAGED = ['DATABASE_URL', 'CORS_ALLOWED_ORIGINS', 'RATE_LIMIT_PER_MINUTE'] as const;
const saved: Partial<Record<(typeof MANAGED)[number], string | undefined>> = {};

beforeEach(() => {
  for (const name of MANAGED) {
    saved[name] = process.env[name];
    delete process.env[name];
  }
  resetEnvCache();
});

afterEach(() => {
  for (const name of MANAGED) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
  resetEnvCache();
});

/**
 * Every route test is signed in as the seeded writer unless it says
 * otherwise, as every request was before sign-in. The real `authenticate`
 * is tested on its own (current-account.test.ts) and against every route
 * with no session (signed-out.test.ts), which unmock it.
 */
vi.mock('@/server/auth/current-account', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/server/auth/current-account')>();
  return { ...real, authenticate: vi.fn(async () => ({ accountId: real.LOCAL_ACCOUNT_ID })) };
});
