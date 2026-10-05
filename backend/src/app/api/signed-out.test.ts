/* eslint-disable security/detect-non-literal-fs-filename -- this test walks the route files it lives beside */
/* eslint-disable security/detect-object-injection -- route[method] indexes by the literal METHODS list */
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

/**
 * Every route that reads or writes a person's work refuses a request with
 * no session, or with a cookie that names none, before it reads anything:
 * no body is parsed, no service is called. Found by walking the route
 * files, so a route added later is held to it without being listed here.
 * The only routes open to anyone are the health check and sign-in's own.
 * The database here knows no sessions, and records what it was asked: the
 * session lookup is the only query a signed-out request may cost.
 */
vi.unmock('@/server/auth/current-account');
const queries = vi.hoisted(() => [] as string[]);
vi.mock('@/server/db/pool', () => ({
  getPool: () => ({
    query: async (sql: string) => {
      queries.push(sql);
      return { rows: [], rowCount: 0 };
    },
  }),
}));

const OPEN = [
  'health/route.ts',
  'auth/session/route.ts',
  'auth/register/route.ts',
  'auth/login/route.ts',
  'auth/logout/route.ts',
  'auth/reset/route.ts',
  'auth/invite/route.ts',
];
const METHODS = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'] as const;
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return routeFiles(full);
    return name === 'route.ts' ? [full] : [];
  });
}

const files = routeFiles(__dirname).map((file) => relative(__dirname, file).split('\\').join('/'));
const guarded = files.filter((file) => !OPEN.includes(file));

type Handler = (
  request: NextRequest,
  context: { params: Promise<Record<string, string>> },
) => Promise<Response>;

describe('signed out', () => {
  it('finds the routes, and every open one is meant to be', () => {
    expect(guarded.length).toBeGreaterThanOrEqual(30);
    for (const open of OPEN) expect(files, open).toContain(open);
  });

  for (const file of guarded) {
    it(`${file} answers 401 to every method, with no session and with a forged one`, async () => {
      const route = (await import(/* @vite-ignore */ `./${file}`)) as Partial<
        Record<(typeof METHODS)[number], Handler>
      >;
      const handlers = METHODS.filter((method) => typeof route[method] === 'function');
      expect(handlers.length, file).toBeGreaterThan(0);
      const path = `/api/${file.replace(/\/?route\.ts$/, '').replace(/\[[^\]]+\]/g, ID)}`;
      for (const method of handlers) {
        for (const cookie of [
          undefined,
          `booklife_session=${'x'.repeat(43)}`,
          'booklife_session=../../etc',
        ]) {
          const request = new NextRequest(`http://localhost:8457${path}`, {
            method,
            headers: {
              'sec-fetch-site': 'same-origin',
              'content-type': 'application/json',
              ...(cookie ? { cookie } : {}),
            },
            body: method === 'GET' ? undefined : '{"title":"Mist"}',
          });
          const params = Promise.resolve({ id: ID, beat: 'opening-image' });
          const response = await route[method]!(request, { params });
          expect(response.status, `${method} ${path} ${cookie ?? 'no cookie'}`).toBe(401);
          expect(response.headers.get('cache-control')).toBe(SECURITY_HEADERS['Cache-Control']);
          expect(request.bodyUsed, `${method} ${path} read its body`).toBe(false);
        }
      }
      // Only the forged-but-well-formed token reached the database, once per method, to find no session.
      expect(queries.length).toBe(handlers.length);
      for (const sql of queries.splice(0)) expect(sql).toMatch(/FROM sessions s/);
    });
  }
});
