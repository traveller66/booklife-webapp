import { api, type ApiPath } from './api';

/**
 * Art Grab's API, as functions, and the pure helpers its pages share: a
 * picture's addresses, the checks a file gets before it is sent, sizes in
 * words, the edit form's draft and diff, and the order of a strip. Types
 * mirror the backend's `art` feature.
 */

/** What a picture is for. Keys match the API. */
export const ART_KINDS = ['cover', 'character', 'page', 'map', 'other'] as const;
export type ArtKind = (typeof ART_KINDS)[number];

/** A picture as a gallery shows it. Its bytes are at `pictureSrc(id)`. */
export interface Picture {
  id: string;
  storyId: string | null;
  storyTitle: string | null;
  characterId: string | null;
  characterName: string | null;
  kind: ArtKind;
  title: string;
  altText: string;
  mimeType: string;
  width: number;
  height: number;
  byteSize: number;
  /** Its place in the story's picture book; null unless it is a page of a story. */
  pagePosition: number | null;
  createdAt: string;
  updatedAt: string;
}

/** A world entry that shows the picture. */
export interface PictureEntryLink {
  id: string;
  name: string;
  worldId: string;
  worldName: string;
}

/** The whole picture, as its own page opens it. */
export interface PictureDetail extends Picture {
  worldEntries: PictureEntryLink[];
}

export interface PictureFilter {
  storyId?: string;
  characterId?: string;
  kind?: ArtKind;
}

export interface NewPicture {
  file: File;
  title?: string;
  altText?: string;
  kind?: ArtKind;
  storyId?: string | null;
  characterId?: string | null;
}

export interface PicturePatch {
  title?: string;
  altText?: string;
  kind?: ArtKind;
  storyId?: string | null;
  characterId?: string | null;
}

export const ART_TITLE_MAX = 200;
export const ALT_TEXT_MAX = 500;
/** The largest file the server takes. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** The kinds of file the server keeps; the file picker offers only these. */
export const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;

const one = (id: string): ApiPath => `/api/art/${encodeURIComponent(id)}`;

/** Where a picture's bytes are: the picture as kept, or its thumbnail (400 px at most). */
export function pictureSrc(id: string, size: 'image' | 'thumbnail' = 'image'): ApiPath {
  return `${one(id)}/${size}`;
}

/** The pictures matching the filter, each part optional; `more` when the server held some back. */
export function listPictures(filter: PictureFilter = {}): Promise<{ pictures: Picture[]; more: boolean }> {
  const query = new URLSearchParams();
  if (filter.storyId) query.set('storyId', filter.storyId);
  if (filter.characterId) query.set('characterId', filter.characterId);
  if (filter.kind) query.set('kind', filter.kind);
  const search = query.toString();
  return api<{ pictures: Picture[]; more: boolean }>(search ? `/api/art?${search}` : '/api/art');
}

export function getPicture(id: string): Promise<PictureDetail> {
  return api<{ picture: PictureDetail }>(one(id)).then((data) => data.picture);
}

/** Sends the file and its fields as a form; empty fields are left out, so the server's defaults hold. */
export function uploadPicture(input: NewPicture): Promise<PictureDetail> {
  const form = new FormData();
  form.append('file', input.file, input.file.name);
  if (input.title?.trim()) form.append('title', input.title);
  if (input.altText?.trim()) form.append('altText', input.altText);
  if (input.kind) form.append('kind', input.kind);
  if (input.storyId) form.append('storyId', input.storyId);
  if (input.storyId && input.characterId) form.append('characterId', input.characterId);
  return api<{ picture: PictureDetail }>('/api/art', { method: 'POST', form }).then((data) => data.picture);
}

export function updatePicture(id: string, patch: PicturePatch): Promise<PictureDetail> {
  return api<{ picture: PictureDetail }>(one(id), { method: 'PATCH', body: patch }).then(
    (data) => data.picture,
  );
}

export function deletePicture(id: string): Promise<void> {
  return api<void>(one(id), { method: 'DELETE' });
}

/** Puts a story's picture-book pages in the order given; answers them in it. */
export function reorderPages(storyId: string, order: string[]): Promise<Picture[]> {
  return api<{ pages: Picture[] }>(`/api/stories/${encodeURIComponent(storyId)}/pages/order`, {
    method: 'PUT',
    body: { order },
  }).then((data) => data.pages);
}

/* ------------------------------------------------------------------ pure helpers */

export function isArtKind(value: string): value is ArtKind {
  return (ART_KINDS as readonly string[]).includes(value);
}

/**
 * Why a file cannot be sent, or null when it can. The server checks the
 * bytes themselves; this only spares the writer a wait for an obvious no.
 */
export function fileProblem(file: Pick<File, 'type' | 'size'>): string | null {
  if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type))
    return 'That is not a picture BookLife can keep. Use a PNG, JPEG, WebP or GIF.';
  if (file.size === 0) return 'That file is empty.';
  if (file.size > MAX_UPLOAD_BYTES)
    return `A picture can be at most ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB. Save a smaller copy and try again.`;
  return null;
}

/** 1536 → "1.5 KB"; 2.5 million → "2.4 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(/\.0$/, '')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`;
}

/** A title made from a file's name, as the server makes one when none is given. */
export function titleFromFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const words = base
    .replace(/\.[^.]*$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return words ? words.slice(0, ART_TITLE_MAX).trim() : 'Untitled picture';
}

/** The longest side of a thumbnail, as the server makes it. */
export const THUMBNAIL_SIDE = 400;

/**
 * A picture's size when shrunk to fit inside `side` × `side`, never
 * enlarged: what a thumbnail measures, so the page saves its space before
 * the bytes arrive.
 */
export function fitInside(
  width: number,
  height: number,
  side = THUMBNAIL_SIDE,
): { width: number; height: number } {
  const scale = Math.min(1, side / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * What the picture shows, for a screen reader, where it stands alone: its
 * description, or else its title. Beside its title (a card, a book's page),
 * a picture uses its description alone, empty when there is none, so its
 * name is not read twice.
 */
export function altOf(picture: Pick<Picture, 'altText' | 'title'>): string {
  return picture.altText.trim() || picture.title;
}

const STRIP_ORDER: Record<ArtKind, number> = { cover: 0, character: 1, page: 2, map: 3, other: 4 };

/** Covers first, then characters, the book's pages in order, maps and the rest; newest first within each. */
export function stripOrder(pictures: Picture[]): Picture[] {
  return [...pictures].sort(
    (a, b) =>
      STRIP_ORDER[a.kind] - STRIP_ORDER[b.kind] ||
      (a.pagePosition ?? 0) - (b.pagePosition ?? 0) ||
      b.createdAt.localeCompare(a.createdAt) ||
      a.id.localeCompare(b.id),
  );
}

/** The editable fields, as the form holds them; '' for no story or character. */
export interface PictureDraft {
  title: string;
  altText: string;
  kind: ArtKind;
  storyId: string;
  characterId: string;
}

export function draftOfPicture(picture: Picture): PictureDraft {
  return {
    title: picture.title,
    altText: picture.altText,
    kind: picture.kind,
    storyId: picture.storyId ?? '',
    characterId: picture.characterId ?? '',
  };
}

/** What changed between the picture as loaded and the form: only those fields are sent. */
export function diffPicture(picture: Picture, draft: PictureDraft): PicturePatch {
  const patch: PicturePatch = {};
  if (draft.title.trim() !== picture.title) patch.title = draft.title.trim();
  if (draft.altText.trim() !== picture.altText) patch.altText = draft.altText.trim();
  if (draft.kind !== picture.kind) patch.kind = draft.kind;
  const storyId = draft.storyId === '' ? null : draft.storyId;
  if (storyId !== picture.storyId) patch.storyId = storyId;
  // A character only goes with a story; with none, the server lets the character go.
  const characterId = storyId === null || draft.characterId === '' ? null : draft.characterId;
  if (characterId !== picture.characterId) patch.characterId = characterId;
  return patch;
}
