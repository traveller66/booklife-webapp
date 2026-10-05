import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { MAX_BODY_BYTES, MAX_UPLOAD_BYTES } from './guards';
import { SECURITY_HEADERS } from './security-headers';
import { guardUpload, guardWrite, refuseStranger, REFUSALS } from './write-guards';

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

describe('guardUpload', () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

  /** A form as a browser sends it: the bytes, its boundary, and its length. */
  async function form(
    build: (form: FormData) => void,
    headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' },
  ) {
    const data = new FormData();
    build(data);
    const encoded = new Request('http://localhost/', { method: 'POST', body: data });
    const bytes = new Uint8Array(await encoded.arrayBuffer());
    return new NextRequest('http://localhost:8457/api/art', {
      method: 'POST',
      headers: {
        'content-type': encoded.headers.get('content-type')!,
        'content-length': String(bytes.length),
        ...headers,
      },
      body: bytes,
    });
  }

  async function refusedWith(request: NextRequest, status: number, message?: string) {
    const result = await guardUpload(request);
    if (!('refused' in result)) throw new Error('expected a refusal');
    expect(result.refused.status).toBe(status);
    if (message) expect(await result.refused.json()).toEqual({ error: message });
    for (const [name, value] of Object.entries(SECURITY_HEADERS))
      expect(result.refused.headers.get(name)).toBe(value);
  }

  it('hands back the file, with its name, and the text fields', async () => {
    const result = await guardUpload(
      await form((f) => {
        f.append('file', new Blob([PNG], { type: 'image/png' }), 'Cover idea.png');
        f.append('title', 'The Cover');
        f.append('storyId', '');
      }),
    );
    if (!('upload' in result)) throw new Error('expected an upload');
    expect(result.upload.file?.name).toBe('Cover idea.png');
    expect(new Uint8Array(result.upload.file!.bytes)).toEqual(PNG);
    expect(result.upload.fields).toEqual({ title: 'The Cover', storyId: '' });
  });

  it('hands back no file when none was sent, for the service to refuse', async () => {
    const result = await guardUpload(await form((f) => f.append('title', 'T')));
    expect(result).toEqual({ upload: { file: null, fields: { title: 'T' } } });
  });

  it('keeps a field named like a prototype as a plain field', async () => {
    const result = await guardUpload(await form((f) => f.append('__proto__', 'x')));
    if (!('upload' in result)) throw new Error('expected an upload');
    expect(Object.getPrototypeOf(result.upload.fields)).toBe(Object.prototype);
    expect(Object.keys(result.upload.fields)).toEqual(['__proto__']);
  });

  it('refuses a stranger with 403 before reading anything', async () => {
    await refusedWith(
      await form((f) => f.append('title', 'T'), {
        'sec-fetch-site': 'cross-site',
        origin: 'https://evil.example',
      }),
      403,
      REFUSALS.origin,
    );
  });

  it('refuses JSON, plain text, and a form without its boundary with 415', async () => {
    for (const type of ['application/json', 'text/plain', 'multipart/form-data', 'image/png']) {
      await refusedWith(
        new NextRequest('http://localhost:8457/api/art', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin', 'content-type': type, 'content-length': '2' },
          body: '{}',
        }),
        415,
        REFUSALS.formType,
      );
    }
  });

  it('refuses a form that does not say how large it is with 411', async () => {
    const request = await form((f) => f.append('title', 'T'));
    request.headers.delete('content-length');
    await refusedWith(request, 411);
  });

  it('refuses a form over the limit with 413, by what it says and by what arrives', async () => {
    const big = await form((f) =>
      f.append('file', new Blob([new Uint8Array(MAX_UPLOAD_BYTES + 1)]), 'big.png'),
    );
    await refusedWith(big, 413, REFUSALS.tooLarge);
    const lying = await form((f) =>
      f.append('file', new Blob([new Uint8Array(MAX_UPLOAD_BYTES + 1)]), 'big.png'),
    );
    lying.headers.set('content-length', '100');
    await refusedWith(lying, 413, REFUSALS.tooLarge);
    expect(REFUSALS.tooLarge).toContain('10 MB');
  });

  it('refuses an empty body, a broken form, two files, a file under another name and a field twice with 400 or 413', async () => {
    const empty = new NextRequest('http://localhost:8457/api/art', {
      method: 'POST',
      headers: {
        'sec-fetch-site': 'same-origin',
        'content-type': 'multipart/form-data; boundary=x',
        'content-length': '0',
      },
    });
    await refusedWith(empty, 413);
    const broken = new NextRequest('http://localhost:8457/api/art', {
      method: 'POST',
      headers: {
        'sec-fetch-site': 'same-origin',
        'content-type': 'multipart/form-data; boundary=x',
        'content-length': '24',
      },
      body: 'not a form at all, sorry',
    });
    await refusedWith(broken, 400, REFUSALS.form);
    for (const build of [
      (f: FormData) => {
        f.append('file', new Blob([PNG]), 'a.png');
        f.append('file', new Blob([PNG]), 'b.png');
      },
      (f: FormData) => f.append('picture', new Blob([PNG]), 'a.png'),
      (f: FormData) => {
        f.append('title', 'One');
        f.append('title', 'Two');
      },
    ]) {
      await refusedWith(await form(build), 400, REFUSALS.form);
    }
  });
});
