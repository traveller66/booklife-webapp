import { describe, expect, it } from 'vitest';
import { fromOwnSite, isJsonRequest, MAX_BODY_BYTES, readJson } from './guards';

const allowed = ['http://localhost:5174', 'https://booklife.example'];
const req = (headers: Record<string, string>) => ({ headers: new Headers(headers) });

describe('fromOwnSite', () => {
  it('trusts the browser’s own verdict when it gives one', () => {
    expect(fromOwnSite(req({ 'sec-fetch-site': 'same-origin' }), allowed)).toBe(true);
    expect(fromOwnSite(req({ 'sec-fetch-site': 'same-site' }), allowed)).toBe(true);
    expect(fromOwnSite(req({ 'sec-fetch-site': 'none' }), allowed)).toBe(true); // typed into the address bar
  });

  it('allows a cross-site request only from an allow-listed origin', () => {
    expect(
      fromOwnSite(req({ 'sec-fetch-site': 'cross-site', origin: 'https://booklife.example' }), allowed),
    ).toBe(true);
    expect(
      fromOwnSite(req({ 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }), allowed),
    ).toBe(false);
    expect(fromOwnSite(req({ 'sec-fetch-site': 'cross-site' }), allowed)).toBe(false);
  });

  it('falls back to Origin, then Referer, for older clients', () => {
    expect(fromOwnSite(req({ origin: 'http://localhost:5174' }), allowed)).toBe(true);
    expect(fromOwnSite(req({ origin: 'https://evil.example' }), allowed)).toBe(false);
    expect(fromOwnSite(req({ referer: 'https://booklife.example/stories/3' }), allowed)).toBe(true);
    expect(fromOwnSite(req({ referer: 'https://evil.example/' }), allowed)).toBe(false);
    expect(fromOwnSite(req({ referer: 'not a url' }), allowed)).toBe(false);
  });

  it('allows a request with no browser headers at all (curl, scripts)', () => {
    expect(fromOwnSite(req({}), allowed)).toBe(true);
  });

  it('reads the allow-list from the environment when not told', () => {
    process.env.CORS_ALLOWED_ORIGINS = 'https://booklife.example';
    expect(fromOwnSite(req({ origin: 'https://booklife.example' }))).toBe(true);
    expect(fromOwnSite(req({ origin: 'http://localhost:5174' }))).toBe(false);
  });
});

describe('isJsonRequest', () => {
  it('accepts application/json, with or without a charset, in any case', () => {
    expect(isJsonRequest(req({ 'content-type': 'application/json' }))).toBe(true);
    expect(isJsonRequest(req({ 'content-type': 'Application/JSON; charset=utf-8' }))).toBe(true);
  });

  it('refuses other types, lookalikes, and no type', () => {
    for (const type of [
      'text/plain',
      'application/jsonp',
      'application/json-patch+json',
      'multipart/form-data',
      '',
    ]) {
      expect(isJsonRequest(req({ 'content-type': type })), type).toBe(false);
    }
    expect(isJsonRequest(req({}))).toBe(false);
  });

  it('refuses a declared body over the limit', () => {
    expect(
      isJsonRequest(req({ 'content-type': 'application/json', 'content-length': String(MAX_BODY_BYTES) })),
    ).toBe(true);
    expect(
      isJsonRequest(
        req({ 'content-type': 'application/json', 'content-length': String(MAX_BODY_BYTES + 1) }),
      ),
    ).toBe(false);
    expect(isJsonRequest(req({ 'content-type': 'application/json', 'content-length': 'huge' }))).toBe(false);
  });
});

describe('readJson', () => {
  const body = (text: string) => ({ text: async () => text });

  it('parses a JSON body', async () => {
    expect(await readJson(body('{"title":"Mist"}'))).toEqual({ title: 'Mist' });
  });

  it('returns undefined for an empty, broken, or oversized body', async () => {
    expect(await readJson(body(''))).toBeUndefined();
    expect(await readJson(body('{"title":'))).toBeUndefined();
    expect(await readJson(body('<script>alert(1)</script>'))).toBeUndefined();
    const big = JSON.stringify({ text: 'x'.repeat(MAX_BODY_BYTES) });
    expect(await readJson(body(big))).toBeUndefined();
  });

  it('measures the limit in bytes, not characters', async () => {
    // Each of these characters is 4 bytes in UTF-8.
    const text = JSON.stringify({ t: '🦋'.repeat(MAX_BODY_BYTES / 4) });
    expect(await readJson(body(text))).toBeUndefined();
  });
});
