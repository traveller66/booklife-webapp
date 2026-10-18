import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseHealth } from '@/server/db/health';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const checkDatabase = vi.fn<() => Promise<DatabaseHealth>>();
vi.mock('@/server/db/health', () => ({ checkDatabase: () => checkDatabase() }));

import { dynamic, GET, runtime } from './route';

const plain = () => new NextRequest('http://localhost:8457/api/health');
const deep = (value = 'true') => new NextRequest(`http://localhost:8457/api/health?database=${value}`);

describe('GET /api/health', () => {
  beforeEach(() => {
    checkDatabase.mockReset();
  });

  it('never caches and runs on Node', () => {
    expect(dynamic).toBe('force-dynamic');
    expect(runtime).toBe('nodejs');
  });

  it('says ok without touching the database unless asked (a host probes this path)', async () => {
    const response = await GET(plain());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      status: 'ok',
      service: 'booklife-backend',
      checks: { database: { status: 'not asked' } },
    });
    expect(typeof body.version).toBe('string');
    expect(new Date(body.time).toISOString()).toBe(body.time);
    expect(checkDatabase).not.toHaveBeenCalled();
    // Anything but database=true is the cheap answer too.
    for (const value of ['false', '1', 'yes', 'TRUE', "true'; DROP TABLE sessions; --"]) {
      expect((await GET(deep(value))).status, value).toBe(200);
    }
    expect(checkDatabase).not.toHaveBeenCalled();
  });

  it('checks the database when asked, and says ok with the schema version when it is up', async () => {
    checkDatabase.mockResolvedValue({ status: 'up', latencyMs: 3, schemaVersion: '1' });
    const response = await GET(deep());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      status: 'ok',
      checks: { database: { status: 'up', latencyMs: 3, schemaVersion: '1' } },
    });
    expect(checkDatabase).toHaveBeenCalledTimes(1);
  });

  it('says degraded with 503 when the database was asked after and is down', async () => {
    checkDatabase.mockResolvedValue({ status: 'down', error: 'unavailable' });
    const response = await GET(deep());
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      status: 'degraded',
      checks: { database: { status: 'down' } },
    });
  });

  it('carries every security header and is never stored', async () => {
    checkDatabase.mockResolvedValue({ status: 'up', latencyMs: 1, schemaVersion: null });
    for (const response of [await GET(plain()), await GET(deep())]) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });

  it('reveals nothing about the machine: no hostnames, paths or settings', async () => {
    checkDatabase.mockResolvedValue({ status: 'up', latencyMs: 1, schemaVersion: '1' });
    for (const text of [await (await GET(plain())).text(), await (await GET(deep())).text()]) {
      expect(text).not.toMatch(/postgres(ql)?:\/\//);
      expect(text).not.toMatch(/[A-Za-z]:\\|\/home\/|\/srv\//);
      expect(text).not.toMatch(/DATABASE_URL|password/i);
    }
  });
});
