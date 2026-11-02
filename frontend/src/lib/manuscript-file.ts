import { chapterLabel, type ProseChapter } from './manuscript';
import { titleCase } from './text';

/**
 * A story as one file the writer keeps, made in the browser from the prose
 * the API hands back: plain text, or Markdown for tools that read it. The
 * book as a reader would have it: the title, each chapter's heading as the
 * editor shows it, the prose, and a scene break between two scenes. Scene
 * titles, summaries and the rest of the outline stay in BookLife, and a
 * scene with no words yet adds nothing. Pure, so it is checked in plain Node.
 */

export type FileFormat = 'txt' | 'md';

export const FILE_KINDS: Record<FileFormat, { extension: string; type: string }> = {
  txt: { extension: 'txt', type: 'text/plain;charset=utf-8' },
  md: { extension: 'md', type: 'text/markdown;charset=utf-8' },
};

/** Between two scenes of a chapter. In Markdown it is also a rule across the page. */
export const SCENE_BREAK = '* * *';

/** A byte-order mark, so Word and Notepad read a .txt as UTF-8 without asking. */
const BOM = '﻿';

/** The whole file, in the format asked for. */
export function manuscriptFile(format: FileFormat, title: string, chapters: ProseChapter[]): string {
  return format === 'md' ? manuscriptMarkdown(title, chapters) : BOM + manuscriptText(title, chapters);
}

/** The book as plain text: headings as they read, the prose as typed. */
export function manuscriptText(title: string, chapters: ProseChapter[]): string {
  return book(
    title,
    chapters,
    (text) => text,
    (paragraph) => paragraph,
  );
}

/**
 * The book as Markdown: `#` for the title, `##` for each chapter, and the
 * prose escaped so that it reads back as the same words. A line break inside
 * a paragraph stays a line break. Asterisks and underscores are left alone:
 * plain text writes *emphasis* that way, and Markdown reads it the same.
 */
export function manuscriptMarkdown(title: string, chapters: ProseChapter[]): string {
  return book(
    title,
    chapters,
    // A heading's closing #s would be dropped, so a title's own last # is escaped.
    (text, level) => `${'#'.repeat(level)} ${escapeMarkdownLine(text).replace(/([^\\])#$/, '$1\\#')}`,
    (paragraph) => paragraph.split('\n').map(escapeMarkdownLine).join('\\\n'),
  );
}

function book(
  title: string,
  chapters: ProseChapter[],
  heading: (text: string, level: 1 | 2) => string,
  paragraph: (text: string) => string,
): string {
  const parts = [heading(oneLine(titleCase(title)), 1)];
  chapters.forEach((chapter, index) => {
    const scenes = chapter.scenes
      .map((scene) => paragraphs(scene.body))
      .filter((found) => found.length > 0)
      .map((found) => found.map(paragraph).join('\n\n'));
    parts.push([heading(oneLine(chapterLabel(chapter, index)), 2), ...interleave(scenes)].join('\n\n'));
  });
  return `${parts.join('\n\n\n')}\n`;
}

/** The scenes with a break between each two. */
function interleave(scenes: string[]): string[] {
  return scenes.flatMap((scene, index) => (index === 0 ? [scene] : [SCENE_BREAK, scene]));
}

/**
 * A scene's prose as its paragraphs: line endings made `\n`, split at blank
 * lines (spaces on a blank line count as blank), each paragraph's trailing
 * spaces dropped. Text inside a paragraph, a first-line indent included,
 * stays as typed. Empty for a scene with no words.
 */
export function paragraphs(body: string): string[] {
  return body
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n/)
    .map((paragraph) => paragraph.replace(/^[ \t\n]*\n/, '').trimEnd())
    .filter((paragraph) => paragraph.trim() !== '');
}

/** A heading on one line, whatever it held. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * One line of prose made safe to read as Markdown: it can only ever be a
 * line of text. Leading spaces go (four would make it code); backslashes,
 * backticks, tildes, pipes, angle brackets, square brackets and ampersands
 * are escaped wherever they are (so no code, fence, strike-through, table,
 * HTML, bracketed link or entity can appear); and a line that would start a
 * heading, a list, a rule or a heading's underline has its first mark
 * escaped. A bare web address stays as typed, and a tool that links those
 * in any text will link it here too.
 */
export function escapeMarkdownLine(line: string): string {
  const escaped = line.trimStart().replace(/[\\`~|<>[\]&]/g, (mark) => `\\${mark}`);
  if (/^(?:[#+=]|[-*_](?=[\s\-*_]|$))/.test(escaped)) return `\\${escaped}`;
  return escaped.replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2');
}

/** A file name for the story: its title made safe (see `safeFileName`), with the format's extension. */
export function manuscriptFileName(title: string, format: FileFormat): string {
  return `${safeFileName(title, 'Manuscript')}.${FILE_KINDS[format].extension}`;
}

/**
 * A file or folder name that every system accepts: the title as the editor
 * shows it, without the characters Windows, macOS or Linux refuse in a name
 * or path, or the direction marks that can make a name show a different
 * extension from its real one; at most 100 characters, and never empty or
 * one of Windows' reserved device names. `fallback` stands in for an empty
 * title and is added to a reserved one.
 */
export function safeFileName(title: string, fallback: string): string {
  return cleanFileName(titleCase(title), fallback);
}

/** The same, for a name kept as typed (a person, a place, a note): nothing is re-cased. */
export function cleanFileName(text: string, fallback: string): string {
  const cleaned = [...text.normalize('NFC')].map((ch) => (unsafeInName(ch) ? ' ' : ch)).join('');
  const trimmed = (name: string) => name.replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '');
  const name = trimmed(trimmed(cleaned).slice(0, 100));
  return name === '' ? fallback : RESERVED.test(name) ? `${name} ${fallback}` : name;
}

const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i;

/** A control character, one a file system refuses, or a direction mark (U+200E, U+200F, U+202A to U+202E, U+2066 to U+2069). */
function unsafeInName(ch: string): boolean {
  const code = ch.codePointAt(0)!;
  return (
    code < 32 ||
    code === 127 ||
    '<>:"/\\|?*'.includes(ch) ||
    code === 0x200e ||
    code === 0x200f ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  );
}
