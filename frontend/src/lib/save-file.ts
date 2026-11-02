/**
 * How long the browser keeps the file's object URL after the click. Saving
 * starts at once in Chrome; Safari and Firefox can take a moment longer, so
 * the URL is let go well after (FileSaver.js waits 40 seconds for the same
 * reason).
 */
export const RELEASE_AFTER_MS = 40_000;

/**
 * Hands the browser a file made on the page to save with the writer's other
 * downloads. Nothing is sent anywhere: the text (or the bytes, for a zip)
 * becomes a Blob, a hidden link to its object URL is clicked, and the URL
 * is released afterwards.
 */
export function saveFile(
  name: string,
  type: string,
  content: string | Uint8Array,
  doc: Document = document,
): void {
  const url = URL.createObjectURL(new Blob([content as BlobPart], { type }));
  const link = doc.createElement('a');
  link.href = url;
  link.download = name;
  link.hidden = true;
  doc.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), RELEASE_AFTER_MS);
}
