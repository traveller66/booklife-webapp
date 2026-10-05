import { describe, expect, it } from 'vitest';
import { noContent, ok, picture, PICTURE_CACHE, problem, publicMessage } from './responses';
import { SECURITY_HEADERS } from './security-headers';

describe('ok', () => {
  it('answers JSON with 200 and every security header', async () => {
    const response = ok({ hello: 'world' });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toMatch(/application\/json/);
    expect(await response.json()).toEqual({ hello: 'world' });
    for (const [name, value] of Object.entries(SECURITY_HEADERS))
      expect(response.headers.get(name)).toBe(value);
  });

  it('takes a status and extra headers', () => {
    const response = ok({ made: true }, { status: 201, headers: { Location: '/api/stories/1' } });
    expect(response.status).toBe(201);
    expect(response.headers.get('Location')).toBe('/api/stories/1');
  });
});

describe('noContent', () => {
  it('answers 204 with no body and every security header', async () => {
    const response = noContent();
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
    for (const [name, value] of Object.entries(SECURITY_HEADERS))
      expect(response.headers.get(name)).toBe(value);
  });
});

describe('picture', () => {
  it('answers the bytes with their type and length, kept privately by the browser, and sandboxed', async () => {
    const bytes = Buffer.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3]);
    const response = picture(bytes, 'image/webp');
    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
    expect(response.headers.get('Content-Type')).toBe('image/webp');
    expect(response.headers.get('Content-Length')).toBe(String(bytes.length));
    expect(response.headers.get('Content-Disposition')).toBe('inline');
    expect(response.headers.get('Cache-Control')).toBe(PICTURE_CACHE);
    expect(PICTURE_CACHE).toMatch(/^private,/);
    expect(response.headers.get('Content-Security-Policy')).toBe(
      `${SECURITY_HEADERS['Content-Security-Policy']}; sandbox`,
    );
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      if (name !== 'Cache-Control' && name !== 'Content-Security-Policy') {
        expect(response.headers.get(name)).toBe(value);
      }
    }
  });
});

describe('problem', () => {
  it('answers { error } with the status, plus any extra fields', async () => {
    const response = problem(404, 'No such story.', { id: 7 });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'No such story.', id: 7 });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
});

describe('publicMessage', () => {
  it('hides the real error in production', () => {
    expect(
      publicMessage(
        new Error('relation "stories" does not exist at /srv/app/x.ts'),
        'Could not save.',
        'production',
      ),
    ).toBe('Could not save.');
  });

  it('shows the real error in development, with the fallback for messageless errors', () => {
    expect(publicMessage(new Error('boom'), 'fallback', 'development')).toBe('boom');
    expect(publicMessage(new Error(''), 'fallback', 'development')).toBe('fallback');
    expect(publicMessage('not an error', 'fallback', 'development')).toBe('fallback');
  });

  it('reads NODE_ENV when not told', () => {
    expect(publicMessage(new Error('x'), 'fallback')).toBe('x'); // tests run with NODE_ENV=test
  });
});
