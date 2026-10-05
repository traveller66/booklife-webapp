/**
 * Title case, the way a book's running heads do it: every word capitalised
 * except the small ones (a, the, of, and…), which stay lower-case unless
 * they begin or end the title or follow a separator. A word that already
 * has a capital inside it (BookLife, AI) is left as it is. Pure, so the
 * content tests can hold every heading to it.
 */

/** The words that stay lower-case in the middle of a title. */
export const SMALL_WORDS = new Set([
  'a',
  'an',
  'the',
  'and',
  'but',
  'or',
  'nor',
  'for',
  'so',
  'yet',
  'as',
  'at',
  'by',
  'in',
  'of',
  'on',
  'to',
  'up',
  'vs',
  'from',
  'with',
  'into',
  'onto',
  'over',
  'than',
  'via',
  'per',
]);

/** Where a new title begins inside one string: after a colon, a dash, or a middle dot. */
const SEPARATOR = /[:·—–]/;

function capitalise(word: string): string {
  // The first letter, wherever it is (after an opening quote or bracket).
  return word.replace(/\p{L}/u, (letter) => letter.toUpperCase());
}

/** A word with a capital anywhere after its first letter was spelt on purpose (BookLife, AI, iPhone). */
function spelledOnPurpose(word: string): boolean {
  return /\p{L}/u.test(word.slice(1)) && word.slice(1) !== word.slice(1).toLowerCase();
}

export function titleCase(text: string): string {
  const words = text.split(/(\s+)/);
  const spoken = words.filter((w, i) => i % 2 === 0 && w !== '');
  const last = spoken[spoken.length - 1];
  let startOfTitle = true;
  return words
    .map((word, index) => {
      if (index % 2 === 1 || word === '') return word; // the whitespace between words
      const bare = word.replace(/[^\p{L}\p{N}’']/gu, '').toLowerCase();
      const afterSeparator = startOfTitle;
      startOfTitle = SEPARATOR.test(word);
      if (spelledOnPurpose(word)) return word;
      if (bare === '') return word;
      if (SMALL_WORDS.has(bare) && !afterSeparator && word !== last) return word.toLowerCase();
      // Hyphenated words capitalise each part: "Picture-Book".
      return word
        .split('-')
        .map((part) => capitalise(part.toLowerCase()))
        .join('-');
    })
    .join('');
}
