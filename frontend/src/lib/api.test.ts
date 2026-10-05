import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, isUnreachable, kindOf, SIGNED_OUT_EVENT, type ApiPath } from './api';

const json = (body: unknown, status = 200, type = 'application/json; charset=utf-8') =>
  new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'content-type': type } });

describe('api', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('GETs a relative address with JSON accepted and same-origin credentials, and returns the JSON', async () => {
    fetchMock.mockResolvedValue(json({ stories: [] }));
    expect(await api('/api/stories')).toEqual({ stories: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/stories');
    expect(init).toMatchObject({ method: 'GET', credentials: 'same-origin' });
    expect((init?.headers as Record<string, string>).accept).toBe('application/json');
    expect((init?.headers as Record<string, string>)['content-type']).toBeUndefined();
    expect(init?.body).toBeUndefined();
  });

  it('sends a body as JSON with the content type set', async () => {
    fetchMock.mockResolvedValue(json({ story: { id: '1' } }, 201));
    await api('/api/stories', { method: 'POST', body: { title: 'Mist' } });
    const [, init] = fetchMock.mock.calls[0]!;
    expect(init).toMatchObject({ method: 'POST', body: '{"title":"Mist"}' });
    expect((init?.headers as Record<string, string>)['content-type']).toBe('application/json');
  });

  it('sends a form as it is, leaving its type and boundary to the browser', async () => {
    fetchMock.mockResolvedValue(json({ picture: { id: '1' } }, 201));
    const form = new FormData();
    form.append('title', 'The Cover');
    await api('/api/art', { method: 'POST', form, body: { ignored: true } });
    const [, init] = fetchMock.mock.calls[0]!;
    expect(init?.body).toBe(form);
    expect((init?.headers as Record<string, string>)['content-type']).toBeUndefined();
    expect((init?.headers as Record<string, string>).accept).toBe('application/json');
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin' });
  });

  it('tells the site when the API says no one is signed in, except on sign-in’s own routes', async () => {
    const heard = vi.fn();
    window.addEventListener(SIGNED_OUT_EVENT, heard);
    fetchMock.mockImplementation(async () => json({ error: 'Sign in to use the workshop.' }, 401));
    const error = await api('/api/stories').catch((e: unknown) => e);
    expect(error).toMatchObject({ kind: 'signed_out', status: 401, message: 'Sign in to use the workshop.' });
    expect(heard).toHaveBeenCalledTimes(1);
    await api('/api/auth/login', { method: 'POST', body: {} }).catch(() => {});
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener(SIGNED_OUT_EVENT, heard);
  });

  it('resolves to undefined on 204', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    expect(await api('/api/stories/1', { method: 'DELETE' })).toBeUndefined();
  });

  it('refuses to call anything but the site’s own API, before touching the network', async () => {
    for (const path of ['https://evil.example/api/x', '/admin', 'api/stories', '//evil.example/api']) {
      await expect(api(path as ApiPath)).rejects.toMatchObject({ kind: 'failed' });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('says unreachable when the network fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const error = await api('/api/stories').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).kind).toBe('unreachable');
    expect(isUnreachable(error)).toBe(true);
  });

  it('says unreachable when a static host answers with the page itself instead of JSON', async () => {
    fetchMock.mockResolvedValue(
      new Response('<!doctype html><title>BookLife</title>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
    );
    await expect(api('/api/stories')).rejects.toMatchObject({ kind: 'unreachable' });
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 })); // no content type at all
    await expect(api('/api/stories')).rejects.toMatchObject({ kind: 'unreachable' });
    fetchMock.mockResolvedValue(
      new Response('not json', { status: 200, headers: { 'content-type': 'application/json' } }),
    );
    await expect(api('/api/stories')).rejects.toMatchObject({ kind: 'unreachable' });
  });

  it('turns a refusal into an ApiError with the server’s message, issues and status', async () => {
    fetchMock.mockResolvedValue(
      json(
        {
          error: 'That story cannot be saved as it is.',
          issues: [{ path: 'title', message: 'A story needs a title.' }],
        },
        400,
      ),
    );
    const error = (await api('/api/stories', { method: 'POST', body: {} }).catch(
      (e: unknown) => e,
    )) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.kind).toBe('invalid');
    expect(error.status).toBe(400);
    expect(error.message).toBe('That story cannot be saved as it is.');
    expect(error.issues).toEqual([{ path: 'title', message: 'A story needs a title.' }]);
    expect(isUnreachable(error)).toBe(false);
  });

  it('maps 404, 403, 429 and the rest', async () => {
    fetchMock.mockResolvedValue(json({ error: 'No such story.' }, 404));
    await expect(api('/api/stories/x')).rejects.toMatchObject({
      kind: 'not_found',
      message: 'No such story.',
    });
    fetchMock.mockResolvedValue(json({ error: 'Too many requests.' }, 429));
    await expect(api('/api/stories')).rejects.toMatchObject({ kind: 'refused' });
    fetchMock.mockResolvedValue(json({ error: 'Could not read the shelf.' }, 500));
    await expect(api('/api/stories')).rejects.toMatchObject({ kind: 'failed', status: 500 });
  });

  it('copes with a problem body that is not what it should be', async () => {
    fetchMock.mockResolvedValue(json({ error: 42, issues: 'nope' }, 400));
    await expect(api('/api/stories')).rejects.toMatchObject({ message: 'Something went wrong.', issues: [] });
    fetchMock.mockResolvedValue(json(null, 500));
    await expect(api('/api/stories')).rejects.toMatchObject({
      kind: 'failed',
      message: 'Something went wrong.',
    });
    fetchMock.mockResolvedValue(
      json({ error: 'x', issues: [{ path: 1 }, { path: 'ok', message: 'fine' }, 'junk'] }, 400),
    );
    await expect(api('/api/stories')).rejects.toMatchObject({ issues: [{ path: 'ok', message: 'fine' }] });
  });
});

describe('kindOf', () => {
  it('names each status', () => {
    expect(kindOf(404)).toBe('not_found');
    expect(kindOf(401)).toBe('signed_out');
    expect(kindOf(400)).toBe('invalid');
    expect(kindOf(415)).toBe('invalid');
    expect(kindOf(411)).toBe('invalid');
    expect(kindOf(413)).toBe('invalid');
    expect(kindOf(403)).toBe('refused');
    expect(kindOf(429)).toBe('refused');
    expect(kindOf(500)).toBe('failed');
    expect(kindOf(502)).toBe('failed');
  });
});
