/**
 * Counting a draft: words, and the manuscript pages they would fill. Pure,
 * so the writing page can show a live count while typing and the shelf can
 * sum what the server stored. The word rule matches the database's
 * generated column (V4): a word is a run of anything that is not whitespace.
 */

/** Words to a manuscript page: the publishing convention for a double-spaced typescript. */
export const WORDS_PER_PAGE = 250;

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (trimmed === '') return 0;
  return trimmed.split(/\s+/).length;
}

/** How many manuscript pages the words would fill; zero only for no words at all. */
export function pagesOf(words: number): number {
  if (words <= 0) return 0;
  return Math.ceil(words / WORDS_PER_PAGE);
}

const grouped = new Intl.NumberFormat('en-GB');

/** "1,240 words", "1 word", "no words yet". */
export function describeWords(words: number): string {
  if (words <= 0) return 'no words yet';
  return `${grouped.format(words)} ${words === 1 ? 'word' : 'words'}`;
}

/** "about 5 pages", "1 page", or '' for no words. */
export function describePages(words: number): string {
  const pages = pagesOf(words);
  if (pages === 0) return '';
  if (pages === 1) return '1 page';
  return `about ${grouped.format(pages)} pages`;
}

/** "3 chapters", "1 chapter", "no chapters yet". */
export function describeChapters(count: number): string {
  if (count <= 0) return 'no chapters yet';
  return `${grouped.format(count)} ${count === 1 ? 'chapter' : 'chapters'}`;
}

/**
 * How far along a draft is towards its target, 0 to 100, whole number; null
 * when there is no target to measure against. Capped at 100.
 */
export function percentOfTarget(words: number, target: number | null): number | null {
  if (target === null || target <= 0) return null;
  return Math.min(100, Math.round((Math.max(0, words) / target) * 100));
}
