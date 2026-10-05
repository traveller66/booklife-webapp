import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { ArtError } from '@/server/features/art/art.errors';
import type { ArtService } from '@/server/features/art/art.service';
import { PICTURE_CACHE } from '@/server/http/responses';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = { file: vi.fn<ArtService['file']>() };
vi.mock('@/server/features/art/art.service', () => ({ artService: () => service }));

import { GET as image, dynamic, runtime } from './route';
import { GET as thumbnail } from '../thumbnail/route';

const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const context = (id = ID) => ({ params: Promise.resolve({ id }) });
const request = (which: string) => new NextRequest(`http://localhost:8457/api/art/${ID}/${which}`);
const bytes = Buffer.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);

describe('/api/art/:id/image and /thumbnail', () => {
  beforeEach(() => {
    service.file.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('never caches on the server and runs on Node', () => {
    expect(dynamic).toBe('force-dynamic');
    expect(runtime).toBe('nodejs');
  });

  it('answers the picture’s bytes, and the thumbnail’s, kept privately for a year and sandboxed', async () => {
    service.file.mockResolvedValue({ bytes, mimeType: 'image/webp', sha256: 'a'.repeat(64) });
    for (const [route, which, small] of [
      [image, 'image', false],
      [thumbnail, 'thumbnail', true],
    ] as const) {
      const response = await route(request(which), context());
      expect(response.status).toBe(200);
      expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
      expect(response.headers.get('content-type')).toBe('image/webp');
      expect(response.headers.get('cache-control')).toBe(PICTURE_CACHE);
      expect(response.headers.get('content-security-policy')).toContain('sandbox');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(service.file).toHaveBeenLastCalledWith(LOCAL_ACCOUNT_ID, ID, small);
    }
  });

  it('answers 404 as JSON that is never kept, and 500 without the inside', async () => {
    for (const route of [image, thumbnail]) {
      service.file.mockRejectedValueOnce(new ArtError('not_found', 'No such picture.'));
      const missing = await route(request('image'), context('nope'));
      expect(missing.status).toBe(404);
      expect(await missing.json()).toEqual({ error: 'No such picture.' });
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(missing.headers.get(name)).toBe(value);

      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.file.mockRejectedValueOnce(new Error('connection lost'));
      const failed = await route(request('image'), context());
      expect(failed.status).toBe(500);
      expect(failed.headers.get('cache-control')).toBe('no-store');
      expect(log).toHaveBeenCalled();
    }
  });
});
