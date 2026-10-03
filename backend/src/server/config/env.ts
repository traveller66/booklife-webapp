import { z } from 'zod';

/**
 * Backend configuration, read from environment variables.
 *
 * Locally these come from backend/.env.local (see .env.example). On a host
 * you set the same names in its dashboard.
 *
 * Everything is read lazily, the first time it is needed, so `next build`
 * works without a database or secrets present. Validation errors name the
 * setting and the problem, never the value.
 */

export const DEFAULT_CORS_ORIGINS = ['http://localhost:5174'];
export const DEFAULT_RATE_LIMIT_PER_MINUTE = 120;

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z
    .string({ error: 'is missing' })
    .regex(/^postgres(ql)?:\/\//, 'must be a postgres:// or postgresql:// connection string'),
});

export type Env = z.infer<typeof EnvSchema>;

/** Where settings come from: process.env, or a plain object in tests. */
export type EnvSource = Record<string, string | undefined>;

let cachedEnv: Env | undefined;

/** Validated settings. Throws a readable error (never containing values) if any are wrong. */
export function getEnv(source: EnvSource = process.env): Env {
  if (!cachedEnv) {
    const parsed = EnvSchema.safeParse(source);
    if (!parsed.success) {
      const problems = parsed.error.issues
        .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
        .join('\n');
      throw new Error(
        `Backend settings are missing or invalid:\n${problems}\n` +
          'Copy backend/.env.example to backend/.env.local and fill it in.',
      );
    }
    cachedEnv = parsed.data;
  }
  return cachedEnv;
}

/** Forgets the cached settings. For tests. */
export function resetEnvCache(): void {
  cachedEnv = undefined;
}

/**
 * Websites allowed to call the API from a browser (CORS). Kept separate from
 * getEnv() so a CORS check never fails just because another setting is wrong.
 */
export function getAllowedOrigins(source: EnvSource = process.env): string[] {
  const raw = source.CORS_ALLOWED_ORIGINS;
  if (!raw || raw.trim() === '') return DEFAULT_CORS_ORIGINS;
  return raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

/** Requests per minute one address may make. Blank or nonsense falls back to the default. */
export function getRateLimitPerMinute(source: EnvSource = process.env): number {
  const raw = source.RATE_LIMIT_PER_MINUTE?.trim();
  // Digits only: no signs, decimals or exponents sneak through Number().
  if (!raw || !/^\d{1,9}$/.test(raw)) return DEFAULT_RATE_LIMIT_PER_MINUTE;
  const value = Number(raw);
  return value > 0 ? value : DEFAULT_RATE_LIMIT_PER_MINUTE;
}
