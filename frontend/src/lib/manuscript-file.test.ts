import { marked } from 'marked';
import { describe, expect, it } from 'vitest';
import type { ProseChapter } from './manuscript';
import {
  escapeMarkdownLine,
  FILE_KINDS,
  manuscriptFile,
  manuscriptFileName,
  cleanFileName,
  safeFileName,
  manuscriptMarkdown,
  manuscriptText,
  paragraphs,
  SCENE_BREAK,
} from './manuscript-file';

let next = 0;
const scene = (body: string, title = '') => ({ id: `s${++next}`, position: next, title, body });
const chapter = (title: string, ...bodies: string[]): ProseChapter => ({
  id: `c${++next}`,
  position: next,
  title,
  scenes: bodies.map((body) => scene(body, 'A scene title the reader never sees')),
});

/** A short book: a titled chapter of two scenes and an empty one, an untitled chapter, an empty chapter. */
const BOOK: ProseChapter[] = [
  chapter('the lane', 'The mist came down.\r\n\r\nShe waited.', '', '  It lifted by noon.\nThe end of it.'),
  chapter('', 'Night.'),
  chapter('the last'),
];

describe('the book as plain text', () => {
  it('reads as a reader would have it: title, chapter headings as the editor shows them, prose, scene breaks', () => {
    expect(manuscriptText('the mist on the lane', BOOK)).toBe(
      [
        'The Mist on the Lane',
        '',
        '',
        'The Lane',
        '',
        'The mist came down.',
        '',
        'She waited.',
        '',
        SCENE_BREAK,
        '',
        '  It lifted by noon.',
        'The end of it.',
        '',
        '',
        'Chapter 2',
        '',
        'Night.',
        '',
        '',
        'The Last',
        '',
      ].join('\n'),
    );
  });

  it('leaves scene titles, and scenes with no words, out', () => {
    const text = manuscriptText('Mist', BOOK);
    expect(text).not.toContain('A scene title the reader never sees');
    expect(text.split(SCENE_BREAK)).toHaveLength(2);
  });

  it('is just the title for a book with no chapters, and keeps a heading on one line', () => {
    expect(manuscriptText('mist', [])).toBe('Mist\n');
    expect(manuscriptText('the\nmist\tand  the lane', [chapter('one\r\ntwo')])).toBe(
      'The Mist and the Lane\n\n\nOne Two\n',
    );
  });
});

describe('the file in each format', () => {
  it('starts a .txt with a byte-order mark, so Word and Notepad read it as UTF-8, and a .md without one', () => {
    expect(manuscriptFile('txt', 'Mist', BOOK)).toBe(`\uFEFF${manuscriptText('Mist', BOOK)}`);
    expect(manuscriptFile('md', 'Mist', BOOK)).toBe(manuscriptMarkdown('Mist', BOOK));
    expect(manuscriptFile('md', 'Mist', BOOK).charCodeAt(0)).toBe('#'.charCodeAt(0));
  });

  it('names each kind with its extension and a UTF-8 type', () => {
    expect(FILE_KINDS).toEqual({
      txt: { extension: 'txt', type: 'text/plain;charset=utf-8' },
      md: { extension: 'md', type: 'text/markdown;charset=utf-8' },
    });
  });
});

describe('the book as Markdown', () => {
  it('uses # for the title, ## for chapters, a rule between scenes, and keeps a line break inside a paragraph', () => {
    expect(manuscriptMarkdown('the mist on the lane', BOOK)).toBe(
      [
        '# The Mist on the Lane',
        '',
        '',
        '## The Lane',
        '',
        'The mist came down.',
        '',
        'She waited.',
        '',
        '* * *',
        '',
        'It lifted by noon.\\',
        'The end of it.',
        '',
        '',
        '## Chapter 2',
        '',
        'Night.',
        '',
        '',
        '## The Last',
        '',
      ].join('\n'),
    );
  });

  it('keeps a heading’s own last # from being read as a closing mark', () => {
    expect(manuscriptMarkdown('act #', [chapter('C#'), chapter('#'), chapter('##')])).toBe(
      ['# Act \\#', '## C\\#', '## \\#', '## \\#\\#'].join('\n\n\n') + '\n',
    );
  });

  it('leaves *emphasis* as plain text writes it, so Markdown reads it the same', () => {
    const html = marked.parse(manuscriptMarkdown('Mist', [chapter('', 'She *knew*, and _so_ did he.')]), {
      async: false,
    });
    expect(html).toContain('<p>She <em>knew</em>, and <em>so</em> did he.</p>');
  });
});

describe('a line of prose made safe for Markdown', () => {
  it.each([
    ['Plain words, left alone.', 'Plain words, left alone.'],
    ['*sigh*, she said', '*sigh*, she said'],
    ['    four spaces', 'four spaces'],
    ['\tA tab', 'A tab'],
    ['# heading', '\\# heading'],
    ['> quote', '\\> quote'],
    ['- list', '\\- list'],
    ['-- he said', '\\-- he said'],
    ['-not a list', '-not a list'],
    ['+ list', '\\+ list'],
    ['* list', '\\* list'],
    ['* * *', '\\* * *'],
    ['---', '\\---'],
    ['___', '\\___'],
    ['===', '\\==='],
    ['-', '\\-'],
    ['1. list', '1\\. list'],
    ['2) list', '2\\) list'],
    ['2026.', '2026\\.'],
    ['1984 was a year.', '1984 was a year.'],
    ['```js', '\\`\\`\\`js'],
    ['~~~', '\\~\\~\\~'],
    ['<script>alert(1)</script>', '\\<script\\>alert(1)\\</script\\>'],
    ['[link](javascript:alert(1))', '\\[link\\](javascript:alert(1))'],
    ['a | b', 'a \\| b'],
    ['&copy;', '\\&copy;'],
    ['back\\slash', 'back\\\\slash'],
  ])('%j becomes %j', (line, escaped) => {
    expect(escapeMarkdownLine(line)).toBe(escaped);
  });
});

describe('the prose read back from the Markdown by a real parser', () => {
  /** Lines and paragraphs that would be code, HTML, links, lists, tables or headings if left as they are. */
  const HOSTILE = [
    '# Not a heading',
    '## Nor this',
    '> not a quote',
    '- not a list',
    '+ nor this',
    '* nor this',
    '1. not numbered',
    '2) nor this',
    '    four spaces, not code',
    '\tA tab, not code',
    '```js\nnot = code;\n```',
    '~~~\nnor this\n~~~',
    '~~not struck~~',
    '---',
    '***',
    '___',
    '* * *',
    '===',
    'Underlined?\n---',
    'Underlined?\n===',
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<!-- a comment -->',
    '[a link](javascript:alert(1))',
    '![a picture](x.png)',
    '[ref]: /somewhere',
    'Footnote[^1]',
    '`code`',
    '&copy; &amp; &#169;',
    'a | b\n--- | ---\nc | d',
    '| a | b |\n|---|---|',
    'A back\\slash, and one at the end \\',
    '2026. A year.',
    'ünïcödé 🦋 “quotes” — dashes…',
  ];
  const book = [chapter('', HOSTILE.join('\n\n'))];

  function read(markdown: string) {
    const html = marked.parse(markdown, { async: false });
    const doc = new DOMParser().parseFromString(html, 'text/html');
    for (const br of doc.querySelectorAll('br')) br.replaceWith(' ');
    return { doc, tags: new Set([...doc.body.querySelectorAll('*')].map((el) => el.tagName.toLowerCase())) };
  }
  const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

  it('is only headings and paragraphs: no code, HTML, link, list, quote, table, rule or strike-through', () => {
    expect([...read(manuscriptMarkdown('Mist', book)).tags].sort()).toEqual(['h1', 'h2', 'p']);
  });

  it('has the same words as the plain text, mark for mark', () => {
    const { doc } = read(manuscriptMarkdown('Mist', book));
    expect(squash(doc.body.textContent ?? '')).toBe(squash(manuscriptText('Mist', book)));
  });

  it('gives each paragraph its own <p>, and a scene break its rule', () => {
    const { doc, tags } = read(manuscriptMarkdown('Mist', [chapter('', 'One.\n\nTwo.', 'Three.')]));
    expect([...doc.querySelectorAll('p')].map((p) => p.textContent)).toEqual(['One.', 'Two.', 'Three.']);
    expect(tags.has('hr')).toBe(true);
  });

  it('leaves a bare web address as typed; a tool that links addresses links it to exactly that', () => {
    const { doc } = read(manuscriptMarkdown('Mist', [chapter('', 'See https://example.com/a?b=c today.')]));
    expect(squash(doc.body.textContent ?? '')).toBe('Mist Chapter 1 See https://example.com/a?b=c today.');
    expect([...doc.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
      'https://example.com/a?b=c',
    ]);
  });
});

describe('paragraphs', () => {
  it('splits at blank lines, spaces on a blank line included, and any line ending', () => {
    expect(paragraphs('One.\n\nTwo.\r\n\r\nThree.\r\rFour.\n \t \nFive.')).toEqual([
      'One.',
      'Two.',
      'Three.',
      'Four.',
      'Five.',
    ]);
  });

  it('keeps a line break and a first-line indent inside a paragraph, and drops blank lines around', () => {
    expect(paragraphs('\n\n\n   Indented.\nSame paragraph.   \n\n\n\n')).toEqual([
      '   Indented.\nSame paragraph.',
    ]);
  });

  it('finds none in a scene with no words', () => {
    for (const empty of ['', '   ', '\n\n', ' \r\n\t\n ']) expect(paragraphs(empty)).toEqual([]);
  });
});

describe('the file name', () => {
  it('is the title as the editor shows it, with the extension', () => {
    expect(manuscriptFileName('the lane in the mist', 'txt')).toBe('The Lane in the Mist.txt');
    expect(manuscriptFileName('Ünïcödé 🦋 “Quotes”', 'md')).toBe('Ünïcödé 🦋 “Quotes”.md');
  });

  it('never holds a path, a character a file system refuses, or a control character', () => {
    expect(manuscriptFileName('../../etc/passwd', 'md')).toBe('Etc passwd.md');
    expect(manuscriptFileName('C:\\Windows\\System32', 'txt')).toBe('C Windows System32.txt');
    expect(manuscriptFileName('What? <Why>: "this" | that*', 'txt')).toBe('What Why This That.txt');
    expect(manuscriptFileName('Mist\u0000\nLane\u007f', 'txt')).toBe('Mist Lane.txt');
  });

  it('drops direction marks, so a name cannot show another extension than its own', () => {
    const name = manuscriptFileName('Mist\u202Etxt.exe', 'txt');
    expect(name).toBe('Mist txt.exe.txt');
    for (const mark of ['\u200E', '\u200F', '\u202A', '\u202E', '\u2066', '\u2069'])
      expect(manuscriptFileName(`a${mark}b`, 'md')).toBe('A b.md');
  });

  it('trims dots and spaces at either end, and keeps to 100 characters before the extension', () => {
    expect(manuscriptFileName('  The End...  ', 'txt')).toBe('The End.txt');
    const long = manuscriptFileName('word '.repeat(60), 'txt');
    expect(long.length).toBeLessThanOrEqual(104);
    expect(long).toMatch(/^Word( Word)+\.txt$/);
  });

  it('is never empty, and never one of Windows’ reserved names', () => {
    for (const title of ['', '   ', '...', '???', '/'])
      expect(manuscriptFileName(title, 'txt')).toBe('Manuscript.txt');
    expect(manuscriptFileName('con', 'txt')).toBe('Con Manuscript.txt');
    expect(manuscriptFileName('LPT1', 'md')).toBe('LPT1 Manuscript.md');
    expect(manuscriptFileName('Console', 'md')).toBe('Console.md');
  });
});

describe('safeFileName', () => {
  it('cleans a title the same way as the manuscript name, with the fallback given', () => {
    expect(safeFileName('the lane in the mist', 'Story')).toBe('The Lane in the Mist');
    expect(safeFileName('', 'Story')).toBe('Story');
    expect(safeFileName('   ...  ', 'Character')).toBe('Character');
    expect(safeFileName('con', 'Story')).toBe('Con Story');
    expect(safeFileName('../../etc/passwd: <x>|"y"?*', 'Story')).toBe('Etc passwd X y');
    expect(cleanFileName('the lane', 'Story')).toBe('the lane');
    expect(safeFileName('a'.repeat(200), 'Story')).toHaveLength(100);
    expect(manuscriptFileName('con', 'txt')).toBe('Con Manuscript.txt');
  });
});
