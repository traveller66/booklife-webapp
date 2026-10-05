import { crc32, deflateSync } from 'node:zlib';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { ArtError } from './art.errors';
import {
  KEPT_SIDE,
  KEPT_TYPE,
  MAX_INPUT_PIXELS,
  preparePicture,
  sniffImageFormat,
  THUMBNAIL_SIDE,
} from './art.images';

/**
 * The picture checks with real files, made here by sharp itself, and with
 * hostile ones: a script dressed as a picture, an SVG, a truncated JPEG, a
 * header that claims more pixels than any writer's picture has.
 */
const make = (width: number, height: number, channels: 3 | 4 = 3) =>
  sharp({ create: { width, height, channels, background: channels === 4 ? '#11223380' : '#336699' } });

async function refusal(bytes: Buffer): Promise<ArtError> {
  const error = await preparePicture(bytes).then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ArtError);
  expect((error as ArtError).code).toBe('invalid');
  expect((error as ArtError).issues[0]?.path).toBe('file');
  return error as ArtError;
}

/**
 * A well-formed PNG whose header claims `width` × `height`, with almost
 * nothing after it; with `brokenCrc`, its header's checksum is wrong.
 */
function claimedPng(width: number, height: number, brokenCrc = false): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(brokenCrc ? 0 : crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 1; // bit depth
  ihdr[9] = 0; // greyscale
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.alloc(16))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

describe('sniffImageFormat', () => {
  it('knows PNG, JPEG, GIF and WebP by their first bytes', async () => {
    expect(sniffImageFormat(await make(2, 2).png().toBuffer())).toBe('png');
    expect(sniffImageFormat(await make(2, 2).jpeg().toBuffer())).toBe('jpeg');
    expect(sniffImageFormat(await make(2, 2).gif().toBuffer())).toBe('gif');
    expect(sniffImageFormat(Buffer.from('GIF87a......'))).toBe('gif');
    expect(sniffImageFormat(await make(2, 2).webp().toBuffer())).toBe('webp');
  });

  it('knows nothing else, however it is named', async () => {
    for (const bytes of [
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      Buffer.from('<html><script>alert(1)</script></html>'),
      Buffer.from('RIFF\0\0\0\0WAVEfmt '), // RIFF, but sound
      Buffer.from('GIF8'), // cut short
      Buffer.from([0x89, 0x50, 0x4e]),
      Buffer.alloc(0),
      await make(2, 2).tiff().toBuffer(),
      await make(2, 2).avif().toBuffer(),
    ]) {
      expect(sniffImageFormat(bytes)).toBeNull();
    }
  });
});

describe('preparePicture', () => {
  it('keeps a large picture as WebP at most KEPT_SIDE wide, with a thumbnail and a hash', async () => {
    const prepared = await preparePicture(await make(3000, 1500).png().toBuffer());
    expect(prepared).toMatchObject({ mimeType: KEPT_TYPE, width: KEPT_SIDE, height: 1000 });
    expect(prepared.byteSize).toBe(prepared.image.length);
    expect(prepared.sha256).toMatch(/^[0-9a-f]{64}$/);
    const kept = await sharp(prepared.image).metadata();
    expect([kept.format, kept.width, kept.height]).toEqual(['webp', KEPT_SIDE, 1000]);
    const thumb = await sharp(prepared.thumbnail).metadata();
    expect([thumb.format, thumb.width, thumb.height]).toEqual(['webp', THUMBNAIL_SIDE, 200]);
  });

  it('never makes a small picture larger, and keeps its transparency', async () => {
    const prepared = await preparePicture(await make(120, 80, 4).png().toBuffer());
    expect([prepared.width, prepared.height]).toEqual([120, 80]);
    const kept = await sharp(prepared.image).metadata();
    expect(kept.hasAlpha).toBe(true);
    expect((await sharp(prepared.thumbnail).metadata()).width).toBe(120);
  });

  it('drops what a camera records, where and when, and turns the picture the right way up', async () => {
    const photo = await make(400, 200)
      .jpeg()
      .withExif({
        IFD0: { Copyright: 'Someone' },
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 0/1' },
      })
      .withMetadata({ orientation: 6 }) // stored sideways: shown turned a quarter
      .toBuffer();
    expect((await sharp(photo).metadata()).exif).toBeDefined();
    const prepared = await preparePicture(photo);
    const kept = await sharp(prepared.image).metadata();
    expect(kept.exif).toBeUndefined();
    expect(kept.orientation).toBeUndefined();
    expect([prepared.width, prepared.height]).toEqual([200, 400]);
  });

  it('takes the first frame of a GIF, and a WebP and a JPEG as they are', async () => {
    for (const bytes of [
      await make(50, 40).gif().toBuffer(),
      await make(50, 40).webp().toBuffer(),
      await make(50, 40).jpeg().toBuffer(),
    ]) {
      expect(await preparePicture(bytes)).toMatchObject({ width: 50, height: 40, mimeType: 'image/webp' });
    }
  });

  it('refuses what is not a picture it can keep: SVG, a script, an empty file, a picture of another kind', async () => {
    for (const bytes of [
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'),
      Buffer.from('<?xml version="1.0"?><svg/>'),
      Buffer.from('<html><script>alert(1)</script></html>'),
      Buffer.alloc(0),
      await make(10, 10).tiff().toBuffer(),
    ]) {
      const error = await refusal(bytes);
      expect(error.message).toContain('PNG, JPEG, WebP or GIF');
    }
  });

  it('refuses a picture whose bytes say one thing and whose insides say another', async () => {
    // A PNG signature in front of a JPEG: sharp reads the JPEG, the sniff says PNG.
    const jpeg = await make(10, 10).jpeg().toBuffer();
    await refusal(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), jpeg]));
    // A GIF header with a script after it.
    await refusal(Buffer.from('GIF89a/*<script>alert(1)</script>*/'));
  });

  it('refuses a truncated or broken picture', async () => {
    const jpeg = await make(400, 400).jpeg().toBuffer();
    await refusal(jpeg.subarray(0, Math.floor(jpeg.length / 2)));
    const png = await make(400, 400).png().toBuffer();
    await refusal(png.subarray(0, 60));
    const error = await refusal(claimedPng(10, 10, true));
    expect(error.message).toContain('PNG, JPEG, WebP or GIF');
  });

  it('refuses a picture claiming more pixels than MAX_INPUT_PIXELS before decoding it', async () => {
    const side = Math.ceil(Math.sqrt(MAX_INPUT_PIXELS)) + 1;
    const error = await refusal(claimedPng(side, side));
    expect(error.message).toContain(`more than ${MAX_INPUT_PIXELS / 1_000_000} megapixels`);
    await refusal(claimedPng(100_000, 100_000));
  });
});
