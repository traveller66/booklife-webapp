/* eslint-disable security/detect-object-injection -- the keys are the literal MANAGED list below, never input */
import { afterEach, beforeEach } from 'vitest';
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
