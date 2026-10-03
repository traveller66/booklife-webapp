import { describe, expect, it } from 'vitest';
import { ALLOWED_HEADERS, ALLOWED_METHODS, corsHeaders, isOriginAllowed, preflightHeaders } from './cors';

const allowed = ['http://localhost:5174', 'https://booklife-*.vercel.app', 'https://booklife.example'];

describe('isOriginAllowed', () => {
  it('allows exact matches, case-insensitively', () => {
    expect(isOriginAllowed('http://localhost:5174', allowed)).toBe(true);
    expect(isOriginAllowed('HTTPS://BookLife.example', allowed)).toBe(true);
  });

  it('lets a * stand for exactly one hostname label', () => {
    expect(isOriginAllowed('https://booklife-git-dev-rick.vercel.app', allowed)).toBe(true);
    expect(isOriginAllowed('https://booklife-.vercel.app', allowed)).toBe(false); // empty label
    expect(isOriginAllowed('https://booklife-a.b.vercel.app', allowed)).toBe(false); // two labels
  });

  it('refuses lookalikes, path tricks and other schemes', () => {
    for (const origin of [
      'https://booklife.example.evil.com',
      'https://evilbooklife.example',
      'https://booklife.example:8443',
      'http://booklife.example',
      'https://evil.com/.vercel.app',
      'https://booklife-x.vercel.app.evil.com',
      'null',
      'https://localhost:5174',
      'http://localhost:51740',
    ]) {
      expect(isOriginAllowed(origin, allowed), origin).toBe(false);
    }
  });

  it('refuses a missing origin', () => {
    expect(isOriginAllowed(null, allowed)).toBe(false);
    expect(isOriginAllowed(undefined, allowed)).toBe(false);
    expect(isOriginAllowed('', allowed)).toBe(false);
  });

  it('never treats a bare * as "everyone"', () => {
    expect(isOriginAllowed('https://anyone.example', ['*'])).toBe(false);
  });

  it('is not fooled by regex characters in a pattern', () => {
    expect(isOriginAllowed('https://booklifeXexample', ['https://booklife.example'])).toBe(false);
    expect(isOriginAllowed('https://a.example', ['https://(a|b).example'])).toBe(false);
  });
});

describe('headers', () => {
  it('echo the specific origin, allow credentials, and vary on Origin', () => {
    expect(corsHeaders('https://booklife.example')).toEqual({
      'Access-Control-Allow-Origin': 'https://booklife.example',
      'Access-Control-Allow-Credentials': 'true',
      Vary: 'Origin',
    });
  });

  it('answer a preflight with the methods, headers and a cache time', () => {
    const headers = preflightHeaders('http://localhost:5174');
    expect(headers['Access-Control-Allow-Origin']).toBe('http://localhost:5174');
    expect(headers['Access-Control-Allow-Methods']).toBe(ALLOWED_METHODS);
    expect(headers['Access-Control-Allow-Headers']).toBe(ALLOWED_HEADERS);
    expect(headers['Access-Control-Max-Age']).toBe('600');
  });
});
