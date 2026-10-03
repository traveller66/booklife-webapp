import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { SECURITY_HEADERS } from '@/server/http/security-headers';
import { config, getLimiter, proxy, resetLimiter } from './proxy';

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

  it('keeps one limiter across calls and forgets it on reset', () => {
    const first = getLimiter();
    expect(getLimiter()).toBe(first);
    resetLimiter();
    expect(getLimiter()).not.toBe(first);
  });
});
