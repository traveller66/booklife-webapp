import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { MAX_BODY_BYTES } from './guards';
import { SECURITY_HEADERS } from './security-headers';
import { guardWrite, refuseStranger, REFUSALS } from './write-guards';

const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };

function post(headers: Record<string, string>, body?: string) {
  return new NextRequest('http://localhost:8457/api/stories', { method: 'POST', headers, body });
}

describe('guardWrite', () => {
  it('hands back the parsed body for a JSON request from the site', async () => {
    const result = await guardWrite(post(fromSite, '{"title":"Mist"}'));
    expect(result).toEqual({ body: { title: 'Mist' } });
  });

  it('refuses a stranger with 403 before reading the body', async () => {
    const result = await guardWrite(
      post(
        {
          'sec-fetch-site': 'cross-site',
          origin: 'https://evil.example',
          'content-type': 'application/json',
        },
        '{}',
      ),
    );
    expect('refused' in result && result.refused.status).toBe(403);
    expect('refused' in result && (await result.refused.json())).toEqual({ error: REFUSALS.origin });
  });

  it('refuses a body that is not declared JSON with 415', async () => {
    const result = await guardWrite(
      post({ 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' }, '{"title":"Mist"}'),
    );
    expect('refused' in result && result.refused.status).toBe(415);
    const missing = await guardWrite(post({ 'sec-fetch-site': 'same-origin' }, '{}'));
    expect('refused' in missing && missing.refused.status).toBe(415);
  });

  it('refuses a broken, empty or oversized body with 400', async () => {
    for (const body of ['', '{"title":', 'null and void', 'x'.repeat(MAX_BODY_BYTES + 1)]) {
      const result = await guardWrite(post(fromSite, body));
      expect('refused' in result && result.refused.status, body.slice(0, 20)).toBe(400);
    }
  });

  it('puts every security header on a refusal', async () => {
    const result = await guardWrite(post({ 'sec-fetch-site': 'cross-site' }, '{}'));
    if (!('refused' in result)) throw new Error('expected a refusal');
    for (const [name, value] of Object.entries(SECURITY_HEADERS))
      expect(result.refused.headers.get(name)).toBe(value);
  });
});

describe('refuseStranger', () => {
  it('lets the site through and turns a stranger away', () => {
    expect(refuseStranger(post({ 'sec-fetch-site': 'same-origin' }))).toBeUndefined();
    expect(refuseStranger(post({}))).toBeUndefined(); // curl: no browser headers at all
    expect(refuseStranger(post({ 'sec-fetch-site': 'cross-site' }))?.status).toBe(403);
    expect(refuseStranger(post({ origin: 'https://evil.example' }))?.status).toBe(403);
  });
});
