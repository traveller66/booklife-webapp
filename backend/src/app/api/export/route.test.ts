import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { ExportError } from '@/server/features/export/export.errors';
import type { ExportBundle, ExportService } from '@/server/features/export/export.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = { bundle: vi.fn<ExportService['bundle']>() };
vi.mock('@/server/features/export/export.service', () => ({ exportService: () => service }));

import { dynamic, GET, runtime } from './route';

const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const bundle: ExportBundle = {
  target: 'stories',
  stories: [],
  characters: [],
  relationships: [],
  pictures: [],
  worlds: [],
  notes: [],
  goals: null,
};

const get = (query: string) => new NextRequest(`http://localhost:8457/api/export${query}`);

describe('/api/export', () => {
  beforeEach(() => {
    service.bundle.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('never caches and runs on Node', () => {
    expect(dynamic).toBe('force-dynamic');
    expect(runtime).toBe('nodejs');
  });

  it('hands the query to the service for the current account and answers with the bundle, uncached', async () => {
    service.bundle.mockResolvedValue(bundle);
    const response = await GET(get('?target=stories'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ bundle });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(service.bundle).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, { target: 'stories' });
    await GET(get(`?target=story&id=${STORY}`));
    expect(service.bundle).toHaveBeenLastCalledWith(LOCAL_ACCOUNT_ID, { target: 'story', id: STORY });
  });

  it('answers 400 with the issues when the service refuses the query', async () => {
    service.bundle.mockRejectedValue(
      new ExportError('invalid', 'That is not an export BookLife can make.', [
        { path: 'target', message: 'bad' },
      ]),
    );
    for (const query of [
      '',
      '?target=all',
      "?target=story&id=' OR 1=1 --",
      `?target=everything&id=${STORY}`,
    ]) {
      const response = await GET(get(query));
      expect(response.status, query).toBe(400);
      expect(await response.json()).toEqual({
        error: 'That is not an export BookLife can make.',
        issues: [{ path: 'target', message: 'bad' }],
      });
    }
    expect(service.bundle).toHaveBeenLastCalledWith(LOCAL_ACCOUNT_ID, { target: 'everything', id: STORY });
  });

  it('answers 404 when the story or character named is not this account’s', async () => {
    service.bundle.mockRejectedValue(new ExportError('not_found', 'No such story.'));
    const response = await GET(get(`?target=story&id=${STORY}`));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'No such story.' });
  });

  it('answers 500 with the fallback on a surprise, and logs the real error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    service.bundle.mockRejectedValue(new Error('boom'));
    const response = await GET(get('?target=everything'));
    expect(response.status).toBe(500);
    expect(log).toHaveBeenCalledWith('Could not gather the export.', expect.any(Error));
  });

  it('carries every security header on every answer', async () => {
    service.bundle.mockResolvedValueOnce(bundle).mockRejectedValueOnce(new ExportError('not_found', 'No.'));
    for (const response of [await GET(get('?target=stories')), await GET(get('?target=story&id=x'))]) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
