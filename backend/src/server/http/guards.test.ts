import { describe, expect, it } from 'vitest';
import {
  declaredLength,
  fromOwnSite,
  isFormRequest,
  isJsonRequest,
  MAX_BODY_BYTES,
  MAX_UPLOAD_BYTES,
  readCapped,
  readJson,
} from './guards';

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

describe('isFormRequest', () => {
  it('accepts a multipart form with a boundary, in any case', () => {
    expect(isFormRequest(req({ 'content-type': 'multipart/form-data; boundary=----x' }))).toBe(true);
    expect(isFormRequest(req({ 'content-type': 'Multipart/Form-Data;Boundary=abc' }))).toBe(true);
  });

  it('refuses no boundary, other types, lookalikes and no type', () => {
    for (const type of [
      'multipart/form-data',
      'multipart/form-data; boundary=',
      'multipart/mixed; boundary=x',
      'application/json',
      'image/png',
      'multipart/form-dataX; boundary=x',
      '',
    ]) {
      expect(isFormRequest(req({ 'content-type': type })), type).toBe(false);
    }
    expect(isFormRequest(req({}))).toBe(false);
  });
});

describe('declaredLength', () => {
  it('reads a plain number of bytes', () => {
    expect(declaredLength(req({ 'content-length': '1234' }))).toBe(1234);
    expect(declaredLength(req({ 'content-length': '0' }))).toBe(0);
  });

  it('is null when the length is missing or nonsense', () => {
    expect(declaredLength(req({}))).toBeNull();
    for (const raw of ['', '-1', '1e6', '12abc', '0x10', '9'.repeat(13), ' ']) {
      expect(declaredLength(req({ 'content-length': raw })), raw).toBeNull();
    }
  });
});

describe('readCapped', () => {
  const streamOf = (...chunks: Uint8Array<ArrayBuffer>[]) => ({
    body: new ReadableStream<Uint8Array<ArrayBuffer>>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    }),
  });

  it('reads every chunk of a body within the limit', async () => {
    const read = await readCapped(streamOf(new Uint8Array([1, 2]), new Uint8Array([3])), 3);
    expect(read).toEqual(Buffer.from([1, 2, 3]));
  });

  it('stops at the first byte over the limit, and gives nothing for no body or an empty one', async () => {
    let pulled = 0;
    const endless = {
      body: new ReadableStream<Uint8Array<ArrayBuffer>>({
        pull(controller) {
          pulled++;
          controller.enqueue(new Uint8Array(1024));
        },
      }),
    };
    expect(await readCapped(endless, 4096)).toBeUndefined();
    expect(pulled).toBeLessThan(10);
    expect(await readCapped({ body: null }, 10)).toBeUndefined();
    expect(await readCapped(streamOf(), 10)).toBeUndefined();
  });

  it('allows an upload of ten megabytes', () => {
    expect(MAX_UPLOAD_BYTES).toBe(10 * 1024 * 1024);
  });
});
