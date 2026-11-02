import { acts, beats as beatSheet, type Act } from '../content/beats';
import {
  artKinds,
  characterRoles,
  entryKinds,
  relationshipKinds,
  sceneStatuses,
  storyKinds,
  storyStatuses,
  tensionLabels,
} from '../content/site';
import { formatBytes, type Picture } from './art';
import type { Character } from './characters';
import type { ExportBundle, ExportChapter, GoalsExport, StoryBundle, WorldBundle } from './export';
import { formatNumber } from './goals';
import { chapterLabel, sceneLabel, type Scene } from './manuscript';
import {
  cleanFileName,
  escapeMarkdownLine,
  FILE_KINDS,
  manuscriptFile,
  paragraphs,
  safeFileName,
  SCENE_BREAK,
  type FileFormat,
} from './manuscript-file';
import { noteHeading, type Note } from './notes';
import type { Relationship } from './relationships';
import { titleCase } from './text';
import type { ZipEntry } from './zip';

/**
 * An export bundle as files the writer keeps, made on the page: a folder
 * of plain text or Markdown, one file per scene, character, note and entry,
 * with the book itself as one file (as the manuscript download makes it)
 * and `booklife.json`, the bundle as data, so nothing is lost to the
 * formatting. Every name is made safe for every system and unique in its
 * folder. Pure, so the whole shape is checked in plain Node.
 */

/** What an export is made with: the format of every text file, when it was made, and for whom. */
export interface ExportOptions {
  format: FileFormat;
  madeAt: Date;
  /** The writer's name, or null when they have not given one. */
  writer: string | null;
}

/** A finished export: the file to save, and (for a folder) the files inside it. */
export interface ExportFile {
  name: string;
  type: string;
  entries: ZipEntry[];
}

/** A single file, for one character. */
export interface SingleFile {
  name: string;
  type: string;
  text: string;
}

/* ------------------------------------------------------------------ documents */

/** A document before it is written in either format. */
export interface Doc {
  title: string;
  blocks: Block[];
}

export type Block =
  | { kind: 'fields'; fields: Array<[string, string]> }
  | { kind: 'heading'; text: string; level: 2 | 3 }
  | { kind: 'text'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'rule' };

const fields = (...pairs: Array<[string, string | null | undefined]>): Block => ({
  kind: 'fields',
  fields: pairs.filter(
    (pair): pair is [string, string] => typeof pair[1] === 'string' && pair[1].trim() !== '',
  ),
});
const heading = (text: string, level: 2 | 3 = 2): Block => ({ kind: 'heading', text, level });
const text = (value: string): Block => ({ kind: 'text', text: value });
const list = (items: string[]): Block => ({ kind: 'list', items });
const rule: Block = { kind: 'rule' };

/** A heading and its text, or nothing when the text is empty. */
function section(title: string, value: string, level: 2 | 3 = 2): Block[] {
  return value.trim() === '' ? [] : [heading(title, level), text(value)];
}

/** A byte-order mark, so Word and Notepad read a .txt as UTF-8 without asking. */
const BOM = '﻿';

/** The document in the format asked for. */
export function renderDoc(doc: Doc, format: FileFormat): string {
  return format === 'md' ? renderMarkdown(doc) : BOM + renderText(doc);
}

function renderText(doc: Doc): string {
  const parts = doc.blocks
    .map((block) => {
      switch (block.kind) {
        case 'fields':
          return block.fields.map(([label, value]) => `${label}: ${oneLine(value)}`).join('\n');
        case 'heading':
          return oneLine(block.text);
        case 'text':
          return paragraphs(block.text).join('\n\n');
        case 'list':
          return block.items.map((item) => `- ${oneLine(item)}`).join('\n');
        case 'rule':
          return SCENE_BREAK;
      }
    })
    .filter((part) => part !== '');
  return `${[oneLine(doc.title), ...parts].join('\n\n')}\n`;
}

function renderMarkdown(doc: Doc): string {
  const parts = doc.blocks
    .map((block) => {
      switch (block.kind) {
        case 'fields':
          return block.fields
            .map(([label, value]) => `**${label}:** ${escapeMarkdownLine(oneLine(value))}`)
            .join('\\\n');
        case 'heading':
          return markdownHeading(block.text, block.level);
        case 'text':
          return paragraphs(block.text)
            .map((paragraph) => paragraph.split('\n').map(escapeMarkdownLine).join('\\\n'))
            .join('\n\n');
        case 'list':
          return block.items.map((item) => `- ${escapeMarkdownLine(oneLine(item))}`).join('\n');
        case 'rule':
          return SCENE_BREAK;
      }
    })
    .filter((part) => part !== '');
  return `${[markdownHeading(doc.title, 1), ...parts].join('\n\n')}\n`;
}

/** A heading's closing #s would be dropped, so a title's own last # is escaped. */
function markdownHeading(value: string, level: 1 | 2 | 3): string {
  return `${'#'.repeat(level)} ${escapeMarkdownLine(oneLine(value)).replace(/([^\\])#$/, '$1\\#')}`;
}

function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/* ------------------------------------------------------------------ names */

/**
 * The files of one export, each path unique however the titles clash: a
 * second "Mist" becomes "Mist (2)". Names are compared without case, since
 * Windows and macOS do.
 */
export class Folder {
  readonly entries: ZipEntry[] = [];
  private readonly used = new Set<string>();
  private readonly format: FileFormat;

  constructor(format: FileFormat) {
    this.format = format;
  }

  /** Adds a document under `dir` (an empty string for the root), named after `title`. */
  doc(dir: string, title: string, fallback: string, doc: Doc): void {
    this.file(
      dir,
      `${cleanFileName(title, fallback)}.${FILE_KINDS[this.format].extension}`,
      renderDoc(doc, this.format),
    );
  }

  /** Adds a file as given, its name made unique. */
  file(dir: string, name: string, content: string): void {
    this.entries.push({ path: join(dir, this.unique(dir, name)), text: content });
  }

  /** A folder under `dir`, named after `title`; the path to use for what goes inside. */
  dir(dir: string, title: string, fallback: string): string {
    return join(dir, this.unique(dir, cleanFileName(title, fallback)));
  }

  private unique(dir: string, name: string): string {
    const dot = name.lastIndexOf('.');
    const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    for (let n = 1; ; n++) {
      const candidate = n === 1 ? name : `${stem} (${n})${extension}`;
      const key = `${dir}/${candidate}`.toLowerCase();
      if (!this.used.has(key)) {
        this.used.add(key);
        return candidate;
      }
    }
  }
}

function join(dir: string, name: string): string {
  return dir === '' ? name : `${dir}/${name}`;
}

/** "01", "02", … wide enough for the count, so a file manager sorts them in order. */
export function numbered(index: number, count: number, label: string): string {
  return `${String(index + 1).padStart(Math.max(2, String(count).length), '0')} ${label}`;
}

/** The day of an ISO stamp, as 2026-11-01: unambiguous in every country. */
function day(iso: string): string {
  return iso.slice(0, 10);
}

/** "1 scene", "12 scenes". */
function count(n: number, one: string, many = `${one}s`): string {
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}

/* ------------------------------------------------------------------ the documents of each piece */

export function storyDoc(bundle: StoryBundle, worldName: string | null): Doc {
  const { story } = bundle;
  const scenes = bundle.chapters.reduce((sum, chapter) => sum + chapter.scenes.length, 0);
  return {
    title: titleCase(story.title),
    blocks: [
      fields(
        ['Kind', storyKinds[story.kind]],
        ['Status', storyStatuses[story.status]],
        ['Set in', worldName],
        [
          'Length',
          `${count(bundle.chapters.length, 'chapter')}, ${count(scenes, 'scene')}, ${count(story.wordCount, 'word')}`,
        ],
        ['Aiming for', story.targetWords === null ? null : count(story.targetWords, 'word')],
        ['Put away', story.archivedAt === null ? null : day(story.archivedAt)],
        ['Started', day(story.createdAt)],
        ['Last edited', day(story.updatedAt)],
      ),
      ...section('Synopsis', story.synopsis),
    ],
  };
}

export function chapterDoc(chapter: ExportChapter, index: number): Doc {
  return {
    title: chapterLabel(chapter, index),
    blocks: [
      fields(['Scenes', count(chapter.scenes.length, 'scene')]),
      ...section('Summary', chapter.summary),
    ],
  };
}

export function sceneDoc(
  bundle: StoryBundle,
  chapter: ExportChapter,
  chapterIndex: number,
  scene: Scene,
  sceneIndex: number,
): Doc {
  const pov =
    scene.povCharacterId === null ? null : bundle.characters.find((c) => c.id === scene.povCharacterId);
  return {
    title: sceneLabel(scene, sceneIndex),
    blocks: [
      fields(
        ['Chapter', chapterLabel(chapter, chapterIndex)],
        ['Status', scene.status === null ? null : sceneStatuses[scene.status]],
        [
          'Tension',
          scene.tension === null
            ? null
            : `${scene.tension} of 5, ${tensionLabels[scene.tension as 1 | 2 | 3 | 4 | 5]}`,
        ],
        ['Point of view', pov?.name ?? null],
        ['Location', scene.location],
        ['Words', formatNumber(scene.wordCount)],
        ['Last edited', day(scene.updatedAt)],
      ),
      ...section('Summary', scene.summary),
      ...section('Goal', scene.goal),
      rule,
      text(scene.body),
    ],
  };
}

/** The six prompts of the sketch, in the order the profile shows them. */
const SKETCH: Array<[string, keyof Character]> = [
  ['Appearance', 'appearance'],
  ['Voice', 'voice'],
  ['Wants', 'wants'],
  ['Fears', 'fears'],
  ['Wound', 'wound'],
  ['Secret', 'secret'],
];

export function characterDoc(character: Character, ties: Relationship[], pictures: Picture[]): Doc {
  const others = ties
    .filter((tie) => tie.characterA.id === character.id || tie.characterB.id === character.id)
    .map((tie) => {
      const other = tie.characterA.id === character.id ? tie.characterB : tie.characterA;
      return [`${other.name} · ${relationshipKinds[tie.kind]}`, tie.note]
        .filter((part) => part.trim() !== '')
        .join(' · ');
    });
  return {
    title: character.name,
    blocks: [
      fields(
        ['Role', characterRoles[character.role]],
        ['Story', character.storyId === null ? 'None yet: a sketch' : titleCase(character.storyTitle ?? '')],
        ['In a line', character.tagline],
        ['Last edited', day(character.updatedAt)],
      ),
      ...SKETCH.flatMap(([label, key]) => section(label, character[key] as string)),
      ...section('Traits', character.traits),
      ...section('Backstory', character.backstory),
      ...section('Arc', character.arc),
      ...section('Notes', character.notes),
      ...(others.length > 0 ? [heading('Ties'), list(others)] : []),
      ...(pictures.length > 0 ? [heading('Pictures'), list(pictures.map(describePicture))] : []),
    ],
  };
}

export function relationshipsDoc(ties: Relationship[]): Doc {
  return {
    title: 'Relationships',
    blocks: [
      list(
        ties.map((tie) =>
          [`${tie.characterA.name} · ${relationshipKinds[tie.kind]} · ${tie.characterB.name}`, tie.note]
            .filter((part) => part.trim() !== '')
            .join(' · '),
        ),
      ),
    ],
  };
}

/** The beat sheet: the acts and, under each, the beats the writer has filled, with the scene each happens in. */
export function beatSheetDoc(bundle: StoryBundle): Doc {
  const filled = new Map(bundle.beats.map((beat) => [beat.beat, beat]));
  const blocks: Block[] = [];
  for (const act of [1, 2, 3] as Act[]) {
    const own = beatSheet.filter((beat) => beat.act === act && filled.has(beat.key));
    if (own.length === 0) continue;
    blocks.push(heading(acts[act].name));
    for (const beat of own) {
      const saved = filled.get(beat.key)!;
      blocks.push(heading(beat.name, 3));
      const where = saved.sceneId === null ? null : scenePlace(bundle, saved.sceneId);
      blocks.push(fields(['Scene', where]));
      if (saved.note.trim() !== '') blocks.push(text(saved.note));
    }
  }
  return { title: 'The Beat Sheet', blocks };
}

/** "Chapter 1 · The Mist Comes Down", or null when the scene is no longer in the book. */
function scenePlace(bundle: StoryBundle, sceneId: string): string | null {
  for (const [chapterIndex, chapter] of bundle.chapters.entries()) {
    const sceneIndex = chapter.scenes.findIndex((scene) => scene.id === sceneId);
    if (sceneIndex >= 0)
      return `${chapterLabel(chapter, chapterIndex)} · ${sceneLabel(chapter.scenes[sceneIndex]!, sceneIndex)}`;
  }
  return null;
}

export function noteDoc(note: Note): Doc {
  return {
    title: noteHeading(note),
    blocks: [
      fields(
        ['Tags', note.tags.join(', ')],
        ['Source', note.source],
        ['Story', note.storyTitle === null ? null : titleCase(note.storyTitle)],
        ['Last edited', day(note.updatedAt)],
      ),
      text(note.body),
    ],
  };
}

function describePicture(picture: Picture): string {
  return [
    picture.title,
    artKinds[picture.kind],
    `${picture.width} × ${picture.height}`,
    formatBytes(picture.byteSize),
    picture.characterName === null ? null : `of ${picture.characterName}`,
    picture.pagePosition === null ? null : `page ${picture.pagePosition}`,
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

export function picturesDoc(pictures: Picture[]): Doc {
  return {
    title: 'Pictures',
    blocks: [
      text('Listed here, not included: the picture files themselves stay in BookLife.'),
      list(pictures.map(describePicture)),
    ],
  };
}

export function worldDoc(bundle: WorldBundle): Doc {
  const { world } = bundle;
  return {
    title: world.name,
    blocks: [
      fields(
        ['Entries', count(bundle.entries.length, 'entry', 'entries')],
        ['Stories set here', formatNumber(world.storyCount)],
        ['Last edited', day(world.updatedAt)],
      ),
      ...section('Description', world.description),
      ...section('Rules', world.rules),
    ],
  };
}

export function entryDoc(bundle: WorldBundle, entry: WorldBundle['entries'][number]): Doc {
  const parent = entry.parentId === null ? null : bundle.entries.find((e) => e.id === entry.parentId);
  return {
    title: entry.name,
    blocks: [
      fields(
        ['Kind', entryKinds[entry.kind]],
        ['Within', parent?.name ?? null],
        ['World', bundle.world.name],
        ['Last edited', day(entry.updatedAt)],
      ),
      ...section('Summary', entry.summary),
      text(entry.body),
    ],
  };
}

export function goalsDoc(goals: GoalsExport): Doc {
  const total = goals.days.reduce((sum, d) => sum + d.words, 0);
  return {
    title: 'Goals',
    blocks: [
      fields(
        ['Daily target', goals.dailyTarget === null ? 'None' : count(goals.dailyTarget, 'word')],
        ['Weekly target', goals.weeklyTarget === null ? 'None' : count(goals.weeklyTarget, 'word')],
        ['Time zone', goals.timeZone],
        ['Days written', formatNumber(goals.days.length)],
        ['Words added in all', formatNumber(total)],
      ),
      ...(goals.days.length > 0
        ? [heading('Every Day'), list(goals.days.map((d) => `${d.day} · ${count(d.words, 'word')}`))]
        : []),
    ],
  };
}

/* ------------------------------------------------------------------ the folders */

/** What one export holds, for the note at its top. */
function describeBundle(bundle: ExportBundle): string[] {
  const stories = bundle.stories;
  const sum = <T>(pick: (story: StoryBundle) => T[]) =>
    stories.reduce((n, story) => n + pick(story).length, 0);
  const scenes = stories.reduce((n, story) => n + story.chapters.reduce((m, c) => m + c.scenes.length, 0), 0);
  const words = stories.reduce((n, story) => n + story.story.wordCount, 0);
  const characters = sum((s) => s.characters) + bundle.characters.length;
  const ties = sum((s) => s.relationships) + bundle.relationships.length;
  const notes = sum((s) => s.notes) + bundle.notes.length;
  const pictures = sum((s) => s.pictures) + bundle.pictures.length;
  const entries = bundle.worlds.reduce((n, w) => n + w.entries.length, 0);
  const lines = [
    stories.length > 0
      ? `${count(stories.length, 'story', 'stories')}: ${count(
          sum((s) => s.chapters),
          'chapter',
        )}, ${count(scenes, 'scene')}, ${count(words, 'word')}`
      : null,
    characters > 0 ? count(characters, 'character') : null,
    ties > 0 ? count(ties, 'tie') : null,
    sum((s) => s.beats) > 0
      ? count(
          sum((s) => s.beats),
          'beat',
        )
      : null,
    notes > 0 ? count(notes, 'note') : null,
    pictures > 0 ? `${count(pictures, 'picture')} (listed, not included)` : null,
    bundle.worlds.length > 0
      ? `${count(bundle.worlds.length, 'world')} with ${count(entries, 'entry', 'entries')}`
      : null,
    bundle.goals === null ? null : 'the goals',
  ];
  return lines.filter((line): line is string => line !== null);
}

/** What the export is of, in a few words. */
export function describeTarget(bundle: ExportBundle): string {
  switch (bundle.target) {
    case 'story':
      return `One story: ${titleCase(bundle.stories[0]?.story.title ?? '')}`;
    case 'stories':
      return 'Every story';
    case 'character':
      return `One character: ${bundle.characters[0]?.name ?? ''}`;
    case 'characters':
      return 'Every character';
    case 'everything':
      return 'The whole workshop';
  }
}

function aboutDoc(bundle: ExportBundle, options: ExportOptions): Doc {
  return {
    title: 'About This Export',
    blocks: [
      fields(
        ['Made by', 'BookLife'],
        ['Made on', options.madeAt.toISOString()],
        ['For', options.writer],
        ['What', describeTarget(bundle)],
      ),
      heading('It Holds'),
      list(describeBundle(bundle)),
      text(
        'Every file is plain text, made in your browser from what BookLife had saved at the time. booklife.json holds the same things as data, every field as the app keeps it, so nothing is lost to the formatting and a future BookLife can read it back. Pictures are listed, not included: their files stay in BookLife.',
      ),
    ],
  };
}

/** The bundle as data, with when and for whom it was made. */
function dataFile(bundle: ExportBundle, options: ExportOptions): string {
  return `${JSON.stringify({ app: 'BookLife', version: 1, madeAt: options.madeAt.toISOString(), writer: options.writer, ...bundle }, null, 2)}\n`;
}

/** One story's folder: the book, the scenes, the cast, the ties, the beats, the notes, the pictures. */
function storyFolder(
  folder: Folder,
  dir: string,
  bundle: StoryBundle,
  worldName: string | null,
  format: FileFormat,
) {
  folder.doc(dir, 'Story', 'Story', storyDoc(bundle, worldName));
  if (bundle.chapters.length > 0) {
    folder.file(
      dir,
      `${safeFileName(bundle.story.title, 'Manuscript')}.${FILE_KINDS[format].extension}`,
      manuscriptFile(format, bundle.story.title, bundle.chapters),
    );
    const manuscript = folder.dir(dir, 'Manuscript', 'Manuscript');
    bundle.chapters.forEach((chapter, chapterIndex) => {
      const chapterDir = folder.dir(
        manuscript,
        numbered(chapterIndex, bundle.chapters.length, chapterLabel(chapter, chapterIndex)),
        'Chapter',
      );
      if (chapter.summary.trim() !== '')
        folder.doc(chapterDir, 'Chapter', 'Chapter', chapterDoc(chapter, chapterIndex));
      chapter.scenes.forEach((scene, sceneIndex) => {
        folder.doc(
          chapterDir,
          numbered(sceneIndex, chapter.scenes.length, sceneLabel(scene, sceneIndex)),
          'Scene',
          sceneDoc(bundle, chapter, chapterIndex, scene, sceneIndex),
        );
      });
    });
  }
  if (bundle.characters.length > 0) {
    const cast = folder.dir(dir, 'Characters', 'Characters');
    for (const character of bundle.characters) {
      const own = bundle.pictures.filter((picture) => picture.characterId === character.id);
      folder.doc(cast, character.name, 'Character', characterDoc(character, bundle.relationships, own));
    }
  }
  if (bundle.relationships.length > 0)
    folder.doc(dir, 'Relationships', 'Relationships', relationshipsDoc(bundle.relationships));
  if (bundle.beats.length > 0) folder.doc(dir, 'Beat Sheet', 'Beat Sheet', beatSheetDoc(bundle));
  if (bundle.notes.length > 0) {
    const notes = folder.dir(dir, 'Notes', 'Notes');
    for (const note of bundle.notes) folder.doc(notes, noteHeading(note), 'Note', noteDoc(note));
  }
  if (bundle.pictures.length > 0) folder.doc(dir, 'Pictures', 'Pictures', picturesDoc(bundle.pictures));
}

/** A world's folder: the world itself (named `title`) and one file per entry. */
function worldFolder(folder: Folder, dir: string, bundle: WorldBundle, title = 'World') {
  folder.doc(dir, title, 'World', worldDoc(bundle));
  if (bundle.entries.length > 0) {
    const entries = folder.dir(dir, 'Entries', 'Entries');
    for (const entry of bundle.entries) {
      folder.doc(entries, `${entryKinds[entry.kind]} · ${entry.name}`, 'Entry', entryDoc(bundle, entry));
    }
  }
}

/** The stories as folders under `dir`, the put-away ones in their own folder beneath it. */
function storyFolders(folder: Folder, dir: string, bundle: ExportBundle, format: FileFormat) {
  const worldName = (story: StoryBundle) =>
    bundle.worlds.find((w) => w.world.id === story.story.worldId)?.world.name ?? null;
  let putAway: string | null = null;
  for (const story of bundle.stories) {
    const parent =
      story.story.archivedAt === null ? dir : (putAway ??= folder.dir(dir, 'Put Away', 'Put Away'));
    storyFolder(
      folder,
      folder.dir(parent, titleCase(story.story.title), 'Story'),
      story,
      worldName(story),
      format,
    );
  }
}

/** The characters as files under `dir`: the sketches in one folder, then a folder per story's cast. */
function characterFolders(folder: Folder, dir: string, bundle: ExportBundle) {
  const sketches = bundle.characters.filter((character) => character.storyId === null);
  if (sketches.length > 0) {
    const sketchDir = folder.dir(dir, 'Sketches', 'Sketches');
    for (const character of sketches)
      folder.doc(sketchDir, character.name, 'Character', characterDoc(character, [], []));
  }
  const byStory = new Map<string, Character[]>();
  for (const character of bundle.characters) {
    if (character.storyId === null) continue;
    byStory.set(character.storyId, [...(byStory.get(character.storyId) ?? []), character]);
  }
  for (const cast of byStory.values()) {
    const storyDir = folder.dir(dir, titleCase(cast[0]!.storyTitle ?? ''), 'Story');
    for (const character of cast) {
      const own = bundle.pictures.filter((picture) => picture.characterId === character.id);
      folder.doc(storyDir, character.name, 'Character', characterDoc(character, bundle.relationships, own));
    }
  }
}

/**
 * The export as a folder of files: what to call the zip, and everything
 * in it. One story is a folder named after it; every story, everyone and
 * the whole workshop are folders named for the day. A single character is
 * one file instead: see `characterFile`.
 */
export function exportFolder(bundle: ExportBundle, options: ExportOptions): ExportFile {
  const folder = new Folder(options.format);
  const root =
    bundle.target === 'story'
      ? folder.dir('', titleCase(bundle.stories[0]?.story.title ?? ''), 'Story')
      : folder.dir('', rootName(bundle.target, options.madeAt), 'Export');
  folder.doc(root, 'About This Export', 'About', aboutDoc(bundle, options));
  switch (bundle.target) {
    case 'story': {
      const story = bundle.stories[0];
      if (story) storyFolder(folder, root, story, bundle.worlds[0]?.world.name ?? null, options.format);
      for (const world of bundle.worlds)
        worldFolder(folder, folder.dir(root, 'World', 'World'), world, world.world.name);
      break;
    }
    case 'stories': {
      storyFolders(folder, root, bundle, options.format);
      if (bundle.worlds.length > 0) {
        const worlds = folder.dir(root, 'Worlds', 'Worlds');
        for (const world of bundle.worlds)
          worldFolder(folder, folder.dir(worlds, world.world.name, 'World'), world);
      }
      break;
    }
    case 'characters':
    case 'character':
      characterFolders(folder, root, bundle);
      break;
    case 'everything': {
      if (bundle.stories.length > 0)
        storyFolders(folder, folder.dir(root, 'Stories', 'Stories'), bundle, options.format);
      if (bundle.characters.length > 0)
        characterFolders(folder, folder.dir(root, 'Characters', 'Characters'), bundle);
      if (bundle.worlds.length > 0) {
        const worlds = folder.dir(root, 'Worlds', 'Worlds');
        for (const world of bundle.worlds)
          worldFolder(folder, folder.dir(worlds, world.world.name, 'World'), world);
      }
      if (bundle.pictures.length > 0) folder.doc(root, 'Pictures', 'Pictures', picturesDoc(bundle.pictures));
      if (bundle.goals !== null) folder.doc(root, 'Goals', 'Goals', goalsDoc(bundle.goals));
      break;
    }
  }
  // The notes tied to no story ride in every export, so no jot is ever left behind (Rick, 2026-11-01).
  if (bundle.notes.length > 0) {
    const notebook = folder.dir(root, 'Notebook', 'Notebook');
    for (const note of bundle.notes) folder.doc(notebook, noteHeading(note), 'Note', noteDoc(note));
  }
  folder.file(root, 'booklife.json', dataFile(bundle, options));
  return { name: `${root}.zip`, type: 'application/zip', entries: folder.entries };
}

/** "BookLife Stories 2026-11-01": the folder for an export of everything of a kind, named for the day. */
export function rootName(target: ExportBundle['target'], madeAt: Date): string {
  const what = target === 'stories' ? 'Stories' : target === 'characters' ? 'Characters' : 'Export';
  return `BookLife ${what} ${madeAt.toISOString().slice(0, 10)}`;
}

/** One character as one file: the profile, the sketch, their ties and their pictures. */
export function characterFile(bundle: ExportBundle, options: ExportOptions): SingleFile {
  const character = bundle.characters[0];
  if (!character) throw new Error('The export holds no character.');
  const kind = FILE_KINDS[options.format];
  return {
    name: `${cleanFileName(character.name, 'Character')}.${kind.extension}`,
    type: kind.type,
    text: renderDoc(characterDoc(character, bundle.relationships, bundle.pictures), options.format),
  };
}
