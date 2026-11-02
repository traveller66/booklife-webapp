import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { ZIP_TYPE, zipFiles } from './zip';

const at = new Date('2026-11-01T09:30:00Z');

describe('zipFiles', () => {
  it('packs every file under its path, nested folders and all, and reads back the same text', () => {
    const bytes = zipFiles(
      [
        { path: 'Mist/About.txt', text: '﻿About.\n' },
        { path: 'Mist/Manuscript/01 One/01 Scene 1.txt', text: 'The mist came down. ünïcödé 🦋' },
        { path: 'Mist/booklife.json', text: '{"a":1}\n' },
      ],
      at,
    );
    // A zip's first bytes spell PK.
    expect([...bytes.slice(0, 2)]).toEqual([0x50, 0x4b]);
    const files = unzipSync(bytes);
    expect(Object.keys(files)).toEqual([
      'Mist/About.txt',
      'Mist/Manuscript/01 One/01 Scene 1.txt',
      'Mist/booklife.json',
    ]);
    // TextDecoder drops a leading byte-order mark unless told not to; the bytes are in the zip.
    expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(files['Mist/About.txt']!)).toBe('﻿About.\n');
    expect(strFromU8(files['Mist/Manuscript/01 One/01 Scene 1.txt']!)).toBe('The mist came down. ünïcödé 🦋');
  });

  it('gives the same bytes for the same files and the same time, so an export is reproducible', () => {
    const entries = [{ path: 'a.txt', text: 'x'.repeat(5000) }];
    expect(zipFiles(entries, at)).toEqual(zipFiles(entries, at));
    expect(zipFiles(entries, at)).not.toEqual(zipFiles(entries, new Date('2027-01-01T00:00:00Z')));
  });

  it('compresses prose, and packs nothing for no files', () => {
    const prose = 'The mist came down over the lane. '.repeat(400);
    expect(zipFiles([{ path: 'prose.txt', text: prose }], at).length).toBeLessThan(prose.length / 4);
    expect(Object.keys(unzipSync(zipFiles([], at)))).toEqual([]);
  });

  it('is saved as a zip', () => {
    expect(ZIP_TYPE).toBe('application/zip');
  });
});
