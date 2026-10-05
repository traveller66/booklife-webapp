import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { NoteError } from '@/server/features/notes/notes.errors';
import type { Note, NoteSummary } from '@/server/features/notes/notes.repository';
import type { NotesService } from '@/server/features/notes/notes.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  list: vi.fn<NotesService['list']>(),
  create: vi.fn<NotesService['create']>(),
};
vi.mock('@/server/features/notes/notes.service', () => ({ notesService: () => service }));

import { dynamic, GET, POST, runtime } from './route';

const note: Note = {
  id: '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f',
  storyId: null,
  storyTitle: null,
  title: 'Harbour',
  body: 'A dragon sleeps.',
  source: '',
  tags: ['dragons'],
  createdAt: '2026-10-05T09:00:00.000Z',
  updatedAt: '2026-10-05T09:00:00.000Z',
};
const summary: NoteSummary = {
  id: note.id,
  storyId: null,
  storyTitle: null,
  title: 'Harbour',
  excerpt: 'A dragon sleeps.',
  source: '',
  tags: ['dragons'],
  createdAt: note.createdAt,
  updatedAt: note.updatedAt,
};

const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const get = (query = '') => new NextRequest(`http://localhost:8457/api/notes${query}`);
const post = (body: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest('http://localhost:8457/api/notes', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/notes', () => {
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
    it('lists the notes, handing the query string to the service as it came', async () => {
      service.list.mockResolvedValue({ notes: [summary], more: false });
      const response = await GET(get('?q=dragon%20-harbour&tag=north'));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ notes: [summary], more: false });
      expect(service.list).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, { q: 'dragon -harbour', tag: 'north' });
    });

    it('answers 400 for a malformed filter, and says nothing of the inside on a surprise in production', async () => {
      service.list.mockRejectedValueOnce(
        new NoteError('invalid', 'That search cannot be made as it is.', [{ path: 'storyId', message: 'x' }]),
      );
      expect((await GET(get('?storyId=nope'))).status).toBe(400);
      vi.stubEnv('NODE_ENV', 'production');
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      service.list.mockRejectedValueOnce(new Error('relation "notes" does not exist'));
      const response = await GET(get());
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'Could not read the notebook.' });
      expect(log).toHaveBeenCalledWith('Could not read the notebook.', expect.any(Error));
    });
  });

  describe('POST', () => {
    it('creates and answers 201 with where the note lives', async () => {
      service.create.mockResolvedValue(note);
      const response = await POST(post({ body: 'A dragon sleeps.' }));
      expect(response.status).toBe(201);
      expect(response.headers.get('location')).toBe(`/api/notes/${note.id}`);
      expect(await response.json()).toEqual({ note });
      expect(service.create).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, { body: 'A dragon sleeps.' });
    });

    it('runs the write guards first, without touching the service', async () => {
      expect((await POST(post({ body: 'B' }, { 'sec-fetch-site': 'cross-site' }))).status).toBe(403);
      expect(
        (await POST(post({ body: 'B' }, { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' })))
          .status,
      ).toBe(415);
      expect((await POST(post('{'))).status).toBe(400);
      expect((await POST(post(JSON.stringify({ body: 'x'.repeat(300_000) })))).status).toBe(400);
      expect(service.create).not.toHaveBeenCalled();
    });

    it('answers 400 with the issues for a bad note, or a story that is not the writer’s', async () => {
      for (const error of [
        new NoteError('invalid', 'That note cannot be saved as it is.', [
          { path: 'body', message: 'A note needs a few words.' },
        ]),
        new NoteError('story_not_found', 'That story is not on your shelf.', [
          { path: 'storyId', message: 'That story is not on your shelf.' },
        ]),
      ]) {
        service.create.mockRejectedValueOnce(error);
        const response = await POST(post({ body: '' }));
        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ error: error.message, issues: error.issues });
      }
    });
  });

  it('carries every security header on every answer', async () => {
    service.list.mockResolvedValue({ notes: [], more: false });
    service.create.mockResolvedValue(note);
    for (const response of [
      await GET(get()),
      await POST(post({ body: 'B' })),
      await POST(post({ body: 'B' }, { 'sec-fetch-site': 'cross-site' })),
    ]) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
