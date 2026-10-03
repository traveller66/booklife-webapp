import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CORS_ORIGINS,
  DEFAULT_RATE_LIMIT_PER_MINUTE,
  getAllowedOrigins,
  getEnv,
  getRateLimitPerMinute,
  resetEnvCache,
} from './env';

describe('getEnv', () => {
  it('accepts a postgres connection string and defaults NODE_ENV', () => {
    const env = getEnv({ DATABASE_URL: 'postgresql://u:p@localhost:5434/booklife' });
    expect(env.DATABASE_URL).toBe('postgresql://u:p@localhost:5434/booklife');
    expect(env.NODE_ENV).toBe('development');
  });

  it('accepts the short postgres:// scheme too', () => {
    expect(getEnv({ DATABASE_URL: 'postgres://u:p@h/db' }).DATABASE_URL).toBe('postgres://u:p@h/db');
  });

  it('refuses a missing connection string with a readable, value-free message', () => {
    expect(() => getEnv({})).toThrow(/DATABASE_URL: is missing/);
    expect(() => getEnv({})).toThrow(/Copy backend\/.env.example/);
  });

  it('refuses a connection string for the wrong kind of database, without echoing it', () => {
    const secret = 'mysql://root:hunter2@db/booklife';
    let message = '';
    try {
      getEnv({ DATABASE_URL: secret });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/must be a postgres/);
    expect(message).not.toContain('hunter2');
    expect(message).not.toContain('mysql://');
  });

  it('refuses an unknown NODE_ENV', () => {
    expect(() => getEnv({ DATABASE_URL: 'postgres://u:p@h/db', NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('caches the first good read until reset', () => {
    const first = getEnv({ DATABASE_URL: 'postgres://first@h/db' });
    const second = getEnv({ DATABASE_URL: 'postgres://second@h/db' });
    expect(second).toBe(first);
    resetEnvCache();
    expect(getEnv({ DATABASE_URL: 'postgres://second@h/db' }).DATABASE_URL).toBe('postgres://second@h/db');
  });

  it('reads process.env by default', () => {
    process.env.DATABASE_URL = 'postgres://from-process@h/db';
    expect(getEnv().DATABASE_URL).toBe('postgres://from-process@h/db');
  });
});

describe('getAllowedOrigins', () => {
  it('defaults to the local website when unset or blank', () => {
    expect(getAllowedOrigins({})).toEqual(DEFAULT_CORS_ORIGINS);
    expect(getAllowedOrigins({ CORS_ALLOWED_ORIGINS: '   ' })).toEqual(DEFAULT_CORS_ORIGINS);
  });

  it('splits on commas, trims, drops trailing slashes and empties', () => {
    expect(
      getAllowedOrigins({ CORS_ALLOWED_ORIGINS: ' https://booklife.example/ ,, http://localhost:5174//, ' }),
    ).toEqual(['https://booklife.example', 'http://localhost:5174']);
  });

  it('never fails because another setting is wrong', () => {
    expect(() => getAllowedOrigins({ CORS_ALLOWED_ORIGINS: 'https://a.example' })).not.toThrow();
  });
});

describe('getRateLimitPerMinute', () => {
  it('defaults when unset, blank, zero, negative, fractional or nonsense', () => {
    for (const raw of [undefined, '', '  ', '0', '-5', '1.5', 'lots', '1e3']) {
      expect(getRateLimitPerMinute({ RATE_LIMIT_PER_MINUTE: raw }), String(raw)).toBe(
        DEFAULT_RATE_LIMIT_PER_MINUTE,
      );
    }
  });

  it('reads a positive whole number', () => {
    expect(getRateLimitPerMinute({ RATE_LIMIT_PER_MINUTE: ' 30 ' })).toBe(30);
  });
});
