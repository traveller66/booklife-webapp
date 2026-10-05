import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { NoteError } from '@/server/features/notes/notes.errors';
import type { Note } from '@/server/features/notes/notes.repository';
import type { NotesService } from '@/server/features/notes/notes.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const service = {
  get: vi.fn<NotesService['get']>(),
  update: vi.fn<NotesService['update']>(),
  remove: vi.fn<NotesService['remove']>(),
};
vi.mock('@/server/features/notes/notes.service', () => ({ notesService: () => service }));

import { DELETE, dynamic, GET, PATCH, runtime } from './route';

const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const note: Note = {
  id: ID,
  storyId: null,
  storyTitle: null,
  title: 'Harbour',
  body: 'A dragon sleeps.',
  source: '',
  tags: [],
  createdAt: '2026-10-05T09:00:00.000Z',
  updatedAt: '2026-10-05T09:00:00.000Z',
};

const context = (id = ID) => ({ params: Promise.resolve({ id }) });
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const request = (method: string, body?: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(`http://localhost:8457/api/notes/${ID}`, {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api/notes/:id', () => {
  beforeEach(() => {
    for (const fn of Object.values(service)) fn.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('never caches and runs on Node', () => {
    expect(dynamic).toBe('force-dynamic');
    expect(runtime).toBe('nodejs');
  });

  it('GET returns the note, or 404, with the id passed on as it came', async () => {
    service.get.mockResolvedValueOnce(note);
    const response = await GET(request('GET'), context());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ note });
    expect(service.get).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID);
    service.get.mockRejectedValueOnce(new NoteError('not_found', 'No such note.'));
    expect((await GET(request('GET'), context('../etc'))).status).toBe(404);
    expect(service.get).toHaveBeenLastCalledWith(LOCAL_ACCOUNT_ID, '../etc');
  });

  it('PATCH saves the change, or answers 400 and 404', async () => {
    service.update.mockResolvedValueOnce({ ...note, title: 'New' });
    const response = await PATCH(request('PATCH', { title: 'New' }), context());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ note: { ...note, title: 'New' } });
    expect(service.update).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID, { title: 'New' });
    service.update.mockRejectedValueOnce(new NoteError('invalid', 'That change cannot be saved as it is.'));
    expect((await PATCH(request('PATCH', {}), context())).status).toBe(400);
    service.update.mockRejectedValueOnce(new NoteError('not_found', 'No such note.'));
    expect((await PATCH(request('PATCH', { title: 'x' }), context())).status).toBe(404);
  });

  it('PATCH runs the write guards first', async () => {
    expect(
      (await PATCH(request('PATCH', { title: 'x' }, { 'sec-fetch-site': 'cross-site' }), context())).status,
    ).toBe(403);
    expect(
      (
        await PATCH(
          request('PATCH', { title: 'x' }, { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' }),
          context(),
        )
      ).status,
    ).toBe(415);
    expect((await PATCH(request('PATCH', '{'), context())).status).toBe(400);
    expect(service.update).not.toHaveBeenCalled();
  });

  it('DELETE answers 204, 404, or 403 from another site without touching the service', async () => {
    service.remove.mockResolvedValueOnce(undefined);
    const response = await DELETE(request('DELETE'), context());
    expect(response.status).toBe(204);
    expect(service.remove).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, ID);
    service.remove.mockRejectedValueOnce(new NoteError('not_found', 'No such note.'));
    expect((await DELETE(request('DELETE'), context())).status).toBe(404);
    expect(
      (await DELETE(request('DELETE', undefined, { 'sec-fetch-site': 'cross-site' }), context())).status,
    ).toBe(403);
    expect(service.remove).toHaveBeenCalledTimes(2);
  });

  it('answers 500 with the fallback on a surprise, and logs the real error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    service.get.mockRejectedValue(new Error('boom'));
    service.update.mockRejectedValue(new Error('boom'));
    service.remove.mockRejectedValue(new Error('boom'));
    expect((await GET(request('GET'), context())).status).toBe(500);
    expect((await PATCH(request('PATCH', { title: 'x' }), context())).status).toBe(500);
    expect((await DELETE(request('DELETE'), context())).status).toBe(500);
    expect(log).toHaveBeenCalledWith('Could not read the note.', expect.any(Error));
    expect(log).toHaveBeenCalledWith('Could not save the change.', expect.any(Error));
    expect(log).toHaveBeenCalledWith('Could not delete the note.', expect.any(Error));
  });

  it('carries every security header on every answer', async () => {
    service.get.mockResolvedValue(note);
    service.update.mockResolvedValue(note);
    service.remove.mockResolvedValue(undefined);
    for (const response of [
      await GET(request('GET'), context()),
      await PATCH(request('PATCH', { title: 'x' }), context()),
      await DELETE(request('DELETE'), context()),
      await DELETE(request('DELETE', undefined, { 'sec-fetch-site': 'cross-site' }), context()),
    ]) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
