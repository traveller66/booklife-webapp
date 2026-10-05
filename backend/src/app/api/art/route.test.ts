import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { ArtError } from '@/server/features/art/art.errors';
import type { Art, ArtSummary } from '@/server/features/art/art.repository';
import type { ArtService } from '@/server/features/art/art.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  list: vi.fn<ArtService['list']>(),
  create: vi.fn<ArtService['create']>(),
};
vi.mock('@/server/features/art/art.service', () => ({ artService: () => service }));

import { dynamic, GET, POST, runtime } from './route';

const summary: ArtSummary = {
  id: '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f',
  storyId: null,
  storyTitle: null,
  characterId: null,
  characterName: null,
  kind: 'cover',
  title: 'The Cover',
  altText: '',
  mimeType: 'image/webp',
  width: 800,
  height: 1200,
  byteSize: 4321,
  pagePosition: null,
  createdAt: '2026-10-05T09:00:00.000Z',
  updatedAt: '2026-10-05T09:00:00.000Z',
};
const picture: Art = { ...summary, worldEntries: [] };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

const get = (query = '') => new NextRequest(`http://localhost:8457/api/art${query}`);

/** An upload as a browser sends it from the site. */
async function upload(
  build: (form: FormData) => void,
  headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' },
) {
  const form = new FormData();
  build(form);
  const encoded = new Request('http://localhost/', { method: 'POST', body: form });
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

describe('/api/art', () => {
  beforeEach(() => {
    for (const fn of Object.values(service)) fn.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('never caches and runs on Node', () => {
    expect(dynamic).toBe('force-dynamic');
    expect(runtime).toBe('nodejs');
  });

  describe('GET', () => {
    it('lists the pictures, handing the query string to the service as it came', async () => {
      service.list.mockResolvedValue({ art: [summary], more: false });
      const response = await GET(get('?kind=cover&storyId=x'));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ pictures: [summary], more: false });
      expect(service.list).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, { kind: 'cover', storyId: 'x' });
    });

    it('answers 400 for a malformed filter, and says nothing of the inside on a surprise in production', async () => {
      service.list.mockRejectedValueOnce(new ArtError('invalid', 'That list cannot be made as it is.'));
      expect((await GET(get('?kind=svg'))).status).toBe(400);
      vi.stubEnv('NODE_ENV', 'production');
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.list.mockRejectedValueOnce(new Error('relation "art_assets" does not exist'));
      const response = await GET(get());
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'Could not read Art Grab.' });
      expect(log).toHaveBeenCalledWith('Could not read Art Grab.', expect.any(Error));
    });
  });

  describe('POST', () => {
    it('saves the upload and answers 201 with where the picture lives', async () => {
      service.create.mockResolvedValue(picture);
      const response = await POST(
        await upload((form) => {
          form.append('file', new Blob([PNG], { type: 'image/png' }), 'cover.png');
          form.append('kind', 'cover');
        }),
      );
      expect(response.status).toBe(201);
      expect(response.headers.get('location')).toBe(`/api/art/${picture.id}`);
      expect(await response.json()).toEqual({ picture });
      const [account, sent] = service.create.mock.calls[0]!;
      expect(account).toBe(LOCAL_ACCOUNT_ID);
      expect(sent.fields).toEqual({ kind: 'cover' });
      expect(sent.file?.name).toBe('cover.png');
      expect(new Uint8Array(sent.file!.bytes)).toEqual(PNG);
    });

    it('runs the upload guards first, without touching the service', async () => {
      const stranger = await upload((form) => form.append('title', 'T'), {
        'sec-fetch-site': 'cross-site',
        origin: 'https://evil.example',
      });
      expect((await POST(stranger)).status).toBe(403);
      const json = new NextRequest('http://localhost:8457/api/art', {
        method: 'POST',
        headers: {
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          'content-length': '2',
        },
        body: '{}',
      });
      expect((await POST(json)).status).toBe(415);
      const twice = await upload((form) => {
        form.append('title', 'One');
        form.append('title', 'Two');
      });
      expect((await POST(twice)).status).toBe(400);
      expect(service.create).not.toHaveBeenCalled();
    });

    it('answers 400 with the issues for a file that is not a picture, or a story that is not the writer’s', async () => {
      for (const error of [
        new ArtError('invalid', 'That file is not a picture BookLife can keep.', [
          { path: 'file', message: 'x' },
        ]),
        new ArtError('story_not_found', 'That story is not on your shelf.', [
          { path: 'storyId', message: 'y' },
        ]),
        new ArtError('character_not_found', 'That character is not in this picture’s story.'),
      ]) {
        service.create.mockRejectedValueOnce(error);
        const response = await POST(await upload((form) => form.append('file', new Blob([PNG]), 'x.png')));
        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ error: error.message, issues: error.issues });
      }
    });
  });

  it('carries every security header on every answer', async () => {
    service.list.mockResolvedValue({ art: [], more: false });
    service.create.mockResolvedValue(picture);
    for (const response of [
      await GET(get()),
      await POST(await upload((form) => form.append('file', new Blob([PNG]), 'x.png'))),
      await POST(await upload((form) => form.append('title', 'T'), { 'sec-fetch-site': 'cross-site' })),
    ]) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
