import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { SECURITY_HEADERS } from '@/server/http/security-headers';
import {
  config,
  getLimiter,
  isPictureRead,
  limitKey,
  PICTURE_OWN_HEADERS,
  proxy,
  resetLimiter,
} from './proxy';

const api = (init: { method?: string; headers?: Record<string, string> } = {}) =>
  new NextRequest('http://localhost:8457/api/health', {
    method: init.method ?? 'GET',
    headers: init.headers,
  });

function expectSecurityHeaders(headers: Headers) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect(headers.get(name)).toBe(value);
}

describe('proxy', () => {
  beforeEach(() => {
    resetLimiter();
  });

  it('runs for every /api path and nothing else', () => {
    expect(config.matcher).toBe('/api/:path*');
  });

  it('answers a preflight from the website with the allow headers', () => {
    const response = proxy(api({ method: 'OPTIONS', headers: { origin: 'http://localhost:5174' } }));
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5174');
    expect(response.headers.get('Access-Control-Allow-Methods')).toContain('GET');
    expectSecurityHeaders(response.headers);
  });

  it('answers a preflight from a stranger with no allow headers at all', () => {
    const response = proxy(api({ method: 'OPTIONS', headers: { origin: 'https://evil.example' } }));
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(response.headers.get('Vary')).toBe('Origin');
    expectSecurityHeaders(response.headers);
  });

  it('lets a normal request through with CORS for the website and the security headers', () => {
    const response = proxy(api({ headers: { origin: 'http://localhost:5174' } }));
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5174');
    expect(response.headers.get('Access-Control-Allow-Credentials')).toBe('true');
    expect(response.headers.get('X-RateLimit-Remaining')).toMatch(/^\d+$/);
    expectSecurityHeaders(response.headers);
  });

  it('adds no CORS headers for a stranger, but still lets the request through (the browser blocks the read)', () => {
    const response = proxy(api({ headers: { origin: 'https://evil.example' } }));
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(response.status).toBe(200);
  });

  it('honours CORS_ALLOWED_ORIGINS from the environment', () => {
    process.env.CORS_ALLOWED_ORIGINS = 'https://booklife-*.vercel.app';
    expect(
      proxy(api({ headers: { origin: 'https://booklife-git-dev.vercel.app' } })).headers.get(
        'Access-Control-Allow-Origin',
      ),
    ).toBe('https://booklife-git-dev.vercel.app');
    expect(
      proxy(api({ headers: { origin: 'http://localhost:5174' } })).headers.get('Access-Control-Allow-Origin'),
    ).toBeNull();
  });

  it('refuses with 429 and Retry-After once a client is over the limit', async () => {
    process.env.RATE_LIMIT_PER_MINUTE = '2';
    const headers = { 'x-forwarded-for': '203.0.113.9', origin: 'http://localhost:5174' };
    expect(proxy(api({ headers })).status).toBe(200);
    expect(proxy(api({ headers })).status).toBe(200);
    const refused = proxy(api({ headers }));
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Retry-After')).toMatch(/^\d+$/);
    expect(await refused.json()).toEqual({ error: 'Too many requests. Please wait a moment and try again.' });
    // The refusal still carries CORS, so the website can read it and show a message.
    expect(refused.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5174');
    expectSecurityHeaders(refused.headers);
    // Another address is unaffected.
    expect(proxy(api({ headers: { 'x-forwarded-for': '198.51.100.7' } })).status).toBe(200);
  });

  it('does not count preflights against the limit', () => {
    process.env.RATE_LIMIT_PER_MINUTE = '1';
    const headers = { origin: 'http://localhost:5174' };
    proxy(api({ method: 'OPTIONS', headers }));
    proxy(api({ method: 'OPTIONS', headers }));
    expect(proxy(api({ headers })).status).toBe(200);
  });

  it('knows a picture read: GET of an image or a thumbnail, and nothing else', () => {
    const at = (path: string, method = 'GET') => new NextRequest(`http://localhost:8457${path}`, { method });
    const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
    expect(isPictureRead(at(`/api/art/${ID}/image`))).toBe(true);
    expect(isPictureRead(at(`/api/art/${ID}/thumbnail`))).toBe(true);
    for (const [path, method] of [
      [`/api/art/${ID}/image`, 'DELETE'],
      [`/api/art/${ID}`, 'GET'],
      ['/api/art', 'GET'],
      [`/api/art/${ID}/image/x`, 'GET'],
      ['/api/art/a/b/image', 'GET'],
      [`/api/notes/${ID}/image`, 'GET'],
    ] as const) {
      expect(isPictureRead(at(path, method)), `${method} ${path}`).toBe(false);
    }
  });

  it('gives pictures a bucket of their own, so thumbnails cannot use up the rest', () => {
    process.env.RATE_LIMIT_PER_MINUTE = '2';
    const headers = { 'x-forwarded-for': '203.0.113.10' };
    const thumb = () =>
      new NextRequest('http://localhost:8457/api/art/7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f/thumbnail', {
        headers,
      });
    expect(limitKey(thumb())).toBe('203.0.113.10 pictures');
    expect(limitKey(api({ headers }))).toBe('203.0.113.10');
    proxy(thumb());
    proxy(thumb());
    expect(proxy(thumb()).status).toBe(429);
    expect(proxy(api({ headers })).status).toBe(200);
  });

  it('leaves a picture’s caching and policy to its route, and sets every other header', () => {
    const response = proxy(
      new NextRequest('http://localhost:8457/api/art/7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f/image'),
    );
    expect(PICTURE_OWN_HEADERS).toEqual(['Cache-Control', 'Content-Security-Policy']);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(response.headers.get(name)).toBe(
        (PICTURE_OWN_HEADERS as readonly string[]).includes(name) ? null : value,
      );
    }
  });

  it('keeps one limiter across calls and forgets it on reset', () => {
    const first = getLimiter();
    expect(getLimiter()).toBe(first);
    resetLimiter();
    expect(getLimiter()).not.toBe(first);
  });
});
