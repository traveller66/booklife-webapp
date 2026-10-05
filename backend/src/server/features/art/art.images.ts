import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { ArtError } from './art.errors';

/**
 * What happens to an uploaded file before it is kept. The file's name and
 * declared type are never trusted: its first bytes must say PNG, JPEG, WebP
 * or GIF (never SVG, which can carry a script), and sharp must read it as
 * the same thing. Then it is re-encoded, never stored as sent: turned the
 * right way up, shrunk to KEPT_SIDE on its longest side, written as WebP.
 * Re-encoding drops what a camera records (where and when a photo was
 * taken) and anything else hidden in the file. A thumbnail is made from
 * the result.
 *
 * sharp's own cache is off and it works one picture at a time, so an upload
 * on Render's small free instance holds one decoded picture, not several.
 */
sharp.cache(false);
sharp.concurrency(1);

export type ImageFormat = 'png' | 'jpeg' | 'webp' | 'gif';

/** The longest side of a picture as kept, in pixels. Sharp on a screen; not print quality. */
export const KEPT_SIDE = 2000;
/** The longest side of a thumbnail, in pixels. */
export const THUMBNAIL_SIDE = 400;
/** The most pixels an upload may have: 40 megapixels, so a decoded picture fits in memory. */
export const MAX_INPUT_PIXELS = 40_000_000;

/** What is kept for every picture: always WebP. */
export const KEPT_TYPE = 'image/webp';

export interface PreparedPicture {
  image: Buffer;
  thumbnail: Buffer;
  mimeType: typeof KEPT_TYPE;
  width: number;
  height: number;
  /** The kept image's size in bytes. */
  byteSize: number;
  /** The kept image's SHA-256, in hex. */
  sha256: string;
}

const SIGNATURES: readonly { format: ImageFormat; at: number; bytes: readonly number[] }[] = [
  { format: 'png', at: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { format: 'jpeg', at: 0, bytes: [0xff, 0xd8, 0xff] },
  { format: 'gif', at: 0, bytes: [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] }, // GIF87a
  { format: 'gif', at: 0, bytes: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] }, // GIF89a
  { format: 'webp', at: 8, bytes: [0x57, 0x45, 0x42, 0x50] }, // "WEBP" after the RIFF header
];
const RIFF = [0x52, 0x49, 0x46, 0x46];

/** The picture format a file's first bytes declare, or null for anything else. */
export function sniffImageFormat(bytes: Uint8Array): ImageFormat | null {
  for (const signature of SIGNATURES) {
    if (signature.format === 'webp' && !startsWith(bytes, RIFF, 0)) continue;
    if (startsWith(bytes, signature.bytes, signature.at)) return signature.format;
  }
  return null;
}

function startsWith(bytes: Uint8Array, expected: readonly number[], at: number): boolean {
  if (bytes.length < at + expected.length) return false;
  return expected.every((byte, i) => bytes[at + i] === byte);
}

/** Checks, re-encodes and thumbnails an uploaded file. Throws `invalid` (on `file`) when it cannot. */
export async function preparePicture(bytes: Buffer): Promise<PreparedPicture> {
  const format = sniffImageFormat(bytes);
  if (!format) throw notAPicture();

  // The header alone, which decodes nothing, so its size can be judged
  // here with a clear answer; the decode below keeps sharp's own limit too.
  const metadata = await sharp(bytes, { limitInputPixels: false, failOn: 'error' })
    .metadata()
    .catch(() => {
      throw notAPicture();
    });
  if (metadata.format !== format) throw notAPicture();
  if (metadata.width * metadata.height > MAX_INPUT_PIXELS) throw tooManyPixels();

  try {
    const kept = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error', autoOrient: true })
      .resize({ width: KEPT_SIDE, height: KEPT_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true });
    const thumbnail = await sharp(kept.data)
      .resize({ width: THUMBNAIL_SIDE, height: THUMBNAIL_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    return {
      image: kept.data,
      thumbnail,
      mimeType: KEPT_TYPE,
      width: kept.info.width,
      height: kept.info.height,
      byteSize: kept.data.length,
      sha256: createHash('sha256').update(kept.data).digest('hex'),
    };
  } catch {
    throw notAPicture();
  }
}

function notAPicture(): ArtError {
  const message = 'That file is not a picture BookLife can keep. Use a PNG, JPEG, WebP or GIF.';
  return new ArtError('invalid', message, [{ path: 'file', message }]);
}

function tooManyPixels(): ArtError {
  const message = `That picture is too large to open (more than ${MAX_INPUT_PIXELS / 1_000_000} megapixels). Save a smaller copy and try again.`;
  return new ArtError('invalid', message, [{ path: 'file', message }]);
}
