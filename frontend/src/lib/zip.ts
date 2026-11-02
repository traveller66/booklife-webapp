import { strToU8, zipSync, type Zippable } from 'fflate';

/**
 * A zip made on the page, for an export of more than one file: a browser
 * can save one file, and a zip opens as a folder on Windows, macOS and
 * Linux alike. fflate (MIT, no dependencies of its own) writes it; this is
 * the one place it is called. Every file is UTF-8 text, dated with the
 * export's own time so that making the same export twice gives the same
 * bytes. Pure, so it is checked in plain Node by unzipping the result.
 */

/** One file in the zip: its path inside the folder (`/` between parts) and its text. */
export interface ZipEntry {
  path: string;
  text: string;
}

/** The type the browser saves the file with. */
export const ZIP_TYPE = 'application/zip';

/** The compression asked for: DEFLATE's middle setting, plenty for prose. */
export const ZIP_LEVEL = 6;

export function zipFiles(entries: ZipEntry[], at: Date): Uint8Array {
  const files: Zippable = {};
  for (const { path, text } of entries) files[path] = [strToU8(text), { mtime: at }];
  return zipSync(files, { level: ZIP_LEVEL });
}
