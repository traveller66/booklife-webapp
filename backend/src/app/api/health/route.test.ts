import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseHealth } from '@/server/db/health';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const checkDatabase = vi.fn<() => Promise<DatabaseHealth>>();
vi.mock('@/server/db/health', () => ({ checkDatabase: () => checkDatabase() }));

import { dynamic, GET, runtime } from './route';

describe('GET /api/health', () => {
  beforeEach(() => {
    checkDatabase.mockReset();
  });

  it('never caches and runs on Node', () => {
    expect(dynamic).toBe('force-dynamic');
    expect(runtime).toBe('nodejs');
  });

  it('says ok with the schema version when the database is up', async () => {
    checkDatabase.mockResolvedValue({ status: 'up', latencyMs: 3, schemaVersion: '1' });
    const response = await GET();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      status: 'ok',
      service: 'booklife-backend',
      checks: { database: { status: 'up', latencyMs: 3, schemaVersion: '1' } },
    });
    expect(typeof body.version).toBe('string');
    expect(new Date(body.time).toISOString()).toBe(body.time);
  });

  it('says degraded with 503 when the database is down', async () => {
    checkDatabase.mockResolvedValue({ status: 'down', error: 'unavailable' });
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      status: 'degraded',
      checks: { database: { status: 'down' } },
    });
  });

  it('carries every security header and is never stored', async () => {
    checkDatabase.mockResolvedValue({ status: 'up', latencyMs: 1, schemaVersion: null });
    const response = await GET();
    for (const [name, value] of Object.entries(SECURITY_HEADERS))
      expect(response.headers.get(name)).toBe(value);
  });

  it('reveals nothing about the machine: no hostnames, paths or settings', async () => {
    checkDatabase.mockResolvedValue({ status: 'up', latencyMs: 1, schemaVersion: '1' });
    const text = await (await GET()).text();
    expect(text).not.toMatch(/postgres(ql)?:\/\//);
    expect(text).not.toMatch(/[A-Za-z]:\\|\/home\/|\/srv\//);
    expect(text).not.toMatch(/DATABASE_URL|password/i);
  });
});
