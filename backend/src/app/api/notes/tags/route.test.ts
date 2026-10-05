import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import type { NotesService } from '@/server/features/notes/notes.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = { tags: vi.fn<NotesService['tags']>() };
vi.mock('@/server/features/notes/notes.service', () => ({ notesService: () => service }));

import { dynamic, GET, runtime } from './route';

/** A GET of the route, as the site sends it. */
const reading = () => new NextRequest('http://localhost:8457/api/notes/tags');

describe('/api/notes/tags', () => {
  beforeEach(() => {
    service.tags.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('never caches and runs on Node', () => {
    expect(dynamic).toBe('force-dynamic');
    expect(runtime).toBe('nodejs');
  });

  it('returns every tag with its count, with the security headers', async () => {
    service.tags.mockResolvedValue([{ tag: 'dragons', count: 2 }]);
    const response = await GET(reading());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ tags: [{ tag: 'dragons', count: 2 }] });
    expect(service.tags).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID);
    for (const [name, value] of Object.entries(SECURITY_HEADERS))
      expect(response.headers.get(name)).toBe(value);
  });

  it('answers 500 with the fallback on a surprise, and logs the real error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    service.tags.mockRejectedValue(new Error('boom'));
    expect((await GET(reading())).status).toBe(500);
    expect(log).toHaveBeenCalledWith('Could not read the tags.', expect.any(Error));
  });
});
