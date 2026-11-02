import { describe, expect, it } from 'vitest';
import {
  makeChapter,
  makeCharacter,
  makeEntry,
  makeNote,
  makePicture,
  makeRelationship,
  makeScene,
  makeStory,
  makeWorld,
} from '../test/fake-api';
import type { StoryBeat } from './beats';
import type { ExportBundle, StoryBundle } from './export';
import {
  characterFile,
  describeTarget,
  exportFolder,
  Folder,
  numbered,
  renderDoc,
  rootName,
  type Doc,
  type ExportOptions,
} from './export-files';

const madeAt = new Date('2026-11-01T09:30:00Z');
const options: ExportOptions = { format: 'txt', madeAt, writer: 'Rick' };
const md: ExportOptions = { ...options, format: 'md' };

const HOSTILE = "'; DROP TABLE scenes; -- <script>alert(1)</script> ../../etc/passwd";

/** A whole story: two chapters, three scenes, two characters and a tie, a beat, a note, two pictures, set in a world. */
function workshop() {
  const world = makeWorld({ name: 'Caer Mist', description: 'Fog.', rules: 'No iron.' });
  const story = makeStory({
    title: 'the lane in the mist',
    worldId: world.id,
    kind: 'novel',
    status: 'drafting',
    synopsis: 'A lane.\n\nA mist.',
    targetWords: 80000,
  });
  const one = makeChapter(story.id, { position: 1, title: 'the turning', summary: 'In which.' });
  const two = makeChapter(story.id, { position: 2 });
  const mara = makeCharacter(story.id, {
    name: 'Mara Vale',
    role: 'protagonist',
    tagline: 'Never looks back.',
    appearance: 'Tall.',
    backstory: HOSTILE,
    storyTitle: story.title,
  });
  const tom = makeCharacter(story.id, { name: 'Tom Rook', storyTitle: story.title });
  const first = makeScene(one, {
    position: 1,
    title: 'Hostile prose',
    body: `${HOSTILE}\n\n# Not a heading\nShe waited.`,
    summary: 'The mist comes down.',
    goal: 'Unsettle.',
    location: 'The lane',
    povCharacterId: mara.id,
    tension: 3,
    status: 'first_draft',
  });
  const second = makeScene(one, { position: 2, body: 'Then nothing.' });
  const third = makeScene(two, { position: 1, title: 'Hostile prose', body: '' });
  const tie = makeRelationship(mara, tom, { kind: 'rival', note: 'Since the fair.' });
  const beat: StoryBeat = {
    id: 'b1',
    storyId: story.id,
    beat: 'catalyst',
    note: 'A letter arrives.',
    sceneId: first.id,
    createdAt: madeAt.toISOString(),
    updatedAt: madeAt.toISOString(),
  };
  const note = makeNote({
    storyId: story.id,
    storyTitle: story.title,
    title: 'Why the lane is empty',
    body: 'Because.',
    tags: ['lane', 'mist'],
    source: 'A walk',
  });
  const cover = makePicture({ storyId: story.id, storyTitle: story.title, kind: 'cover', title: 'A cover' });
  const portrait = makePicture({
    storyId: story.id,
    storyTitle: story.title,
    characterId: mara.id,
    characterName: mara.name,
    kind: 'character',
    title: 'Mara at the gate',
  });
  const lane = makeEntry(world.id, { name: 'The Lane', kind: 'location', body: 'Long and empty.' });
  const gate = makeEntry(world.id, { name: 'The Gate', kind: 'object', parentId: lane.id });
  const bundle: StoryBundle = {
    story: { ...story, chapterCount: 2, wordCount: 4 },
    chapters: [
      { ...one, scenes: [first, second] },
      { ...two, scenes: [third] },
    ],
    characters: [mara, tom],
    relationships: [tie],
    beats: [beat],
    notes: [note],
    pictures: [cover, portrait],
  };
  const worlds = [{ world, entries: [lane, gate] }];
  return { world, story, mara, tom, first, bundle, worlds };
}

const empty = (target: ExportBundle['target']): ExportBundle => ({
  target,
  stories: [],
  characters: [],
  relationships: [],
  pictures: [],
  worlds: [],
  notes: [],
  goals: null,
});

const paths = (entries: Array<{ path: string }>) => entries.map((e) => e.path);
const read = (entries: Array<{ path: string; text: string }>, path: string) =>
  entries.find((e) => e.path === path)?.text ?? `(no file ${path})`;

describe('one story as a folder', () => {
  const w = workshop();
  const made = exportFolder({ ...empty('story'), stories: [w.bundle], worlds: w.worlds }, options);

  it('is a zip named after the story, holding every piece in its place', () => {
    expect(made.name).toBe('The Lane in the Mist.zip');
    expect(made.type).toBe('application/zip');
    expect(paths(made.entries)).toEqual([
      'The Lane in the Mist/About This Export.txt',
      'The Lane in the Mist/Story.txt',
      'The Lane in the Mist/The Lane in the Mist.txt',
      'The Lane in the Mist/Manuscript/01 The Turning/Chapter.txt',
      'The Lane in the Mist/Manuscript/01 The Turning/01 Hostile Prose.txt',
      'The Lane in the Mist/Manuscript/01 The Turning/02 Scene 2.txt',
      'The Lane in the Mist/Manuscript/02 Chapter 2/01 Hostile Prose.txt',
      'The Lane in the Mist/Characters/Mara Vale.txt',
      'The Lane in the Mist/Characters/Tom Rook.txt',
      'The Lane in the Mist/Relationships.txt',
      'The Lane in the Mist/Beat Sheet.txt',
      'The Lane in the Mist/Notes/Why the lane is empty.txt',
      'The Lane in the Mist/Pictures.txt',
      'The Lane in the Mist/World/Caer Mist.txt',
      'The Lane in the Mist/World/Entries/Place · The Lane.txt',
      'The Lane in the Mist/World/Entries/Object · The Gate.txt',
      'The Lane in the Mist/booklife.json',
    ]);
  });

  it('says what it is at the top', () => {
    const about = read(made.entries, 'The Lane in the Mist/About This Export.txt');
    expect(about).toBe(
      '\uFEFFAbout This Export\n\n' +
        'Made by: BookLife\nMade on: 2026-11-01T09:30:00.000Z\nFor: Rick\nWhat: One story: The Lane in the Mist\n\n' +
        'It Holds\n\n' +
        '- 1 story: 2 chapters, 3 scenes, 4 words\n- 2 characters\n- 1 tie\n- 1 beat\n- 1 note\n- 2 pictures (listed, not included)\n- 1 world with 2 entries\n\n' +
        'Every file is plain text, made in your browser from what BookLife had saved at the time. booklife.json holds the same things as data, every field as the app keeps it, so nothing is lost to the formatting and a future BookLife can read it back. Pictures are listed, not included: their files stay in BookLife.\n',
    );
  });

  it('writes the story, the book, and each scene with its outline above the prose', () => {
    expect(read(made.entries, 'The Lane in the Mist/Story.txt')).toBe(
      '\uFEFFThe Lane in the Mist\n\nKind: Novel\nStatus: Drafting\nSet in: Caer Mist\nLength: 2 chapters, 3 scenes, 4 words\nAiming for: 80,000 words\n' +
        `Started: ${w.story.createdAt.slice(0, 10)}\nLast edited: ${w.story.updatedAt.slice(0, 10)}\n\nSynopsis\n\nA lane.\n\nA mist.\n`,
    );
    expect(read(made.entries, 'The Lane in the Mist/The Lane in the Mist.txt')).toBe(
      `\uFEFFThe Lane in the Mist\n\n\nThe Turning\n\n${HOSTILE}\n\n# Not a heading\nShe waited.\n\n* * *\n\nThen nothing.\n\n\nChapter 2\n`,
    );
    expect(read(made.entries, 'The Lane in the Mist/Manuscript/01 The Turning/01 Hostile Prose.txt')).toBe(
      '\uFEFFHostile Prose\n\nChapter: The Turning\nStatus: First Draft\nTension: 3 of 5, Rising\nPoint of view: Mara Vale\nLocation: The lane\n' +
        `Words: ${w.first.wordCount}\nLast edited: ${w.first.updatedAt.slice(0, 10)}\n\nSummary\n\nThe mist comes down.\n\nGoal\n\nUnsettle.\n\n* * *\n\n${HOSTILE}\n\n# Not a heading\nShe waited.\n`,
    );
    expect(read(made.entries, 'The Lane in the Mist/Manuscript/01 The Turning/Chapter.txt')).toContain(
      'Scenes: 2 scenes\n\nSummary\n\nIn which.',
    );
    // An empty scene: the outline, the break, and nothing after it.
    expect(read(made.entries, 'The Lane in the Mist/Manuscript/02 Chapter 2/01 Hostile Prose.txt')).toMatch(
      /Chapter: Chapter 2\n[\s\S]*\* \* \*\n$/,
    );
  });

  it('writes each character with the sketch, the ties and the pictures of them', () => {
    const mara = read(made.entries, 'The Lane in the Mist/Characters/Mara Vale.txt');
    expect(mara).toContain(
      '\uFEFFMara Vale\n\nRole: Protagonist\nStory: The Lane in the Mist\nIn a line: Never looks back.\n',
    );
    expect(mara).toContain(
      '\n\nAppearance\n\nTall.\n\nBackstory\n\n' +
        HOSTILE +
        '\n\nTies\n\n- Tom Rook · Rival · Since the fair.\n\nPictures\n\n- Mara at the gate · Character · ',
    );
    const tom = read(made.entries, 'The Lane in the Mist/Characters/Tom Rook.txt');
    expect(tom).toContain('Ties\n\n- Mara Vale · Rival · Since the fair.\n');
    expect(tom).not.toContain('Pictures');
    expect(read(made.entries, 'The Lane in the Mist/Relationships.txt')).toBe(
      '\uFEFFRelationships\n\n- Mara Vale · Rival · Tom Rook · Since the fair.\n',
    );
  });

  it('writes the beat sheet under its acts, naming the scene each beat happens in', () => {
    expect(read(made.entries, 'The Lane in the Mist/Beat Sheet.txt')).toBe(
      '\uFEFFThe Beat Sheet\n\nAct One · The World as It Is\n\nCatalyst\n\nScene: The Turning · Hostile Prose\n\nA letter arrives.\n',
    );
  });

  it('writes the notes, the list of pictures, and the world with its entries', () => {
    expect(read(made.entries, 'The Lane in the Mist/Notes/Why the lane is empty.txt')).toMatch(
      /^\uFEFFWhy the lane is empty\n\nTags: lane, mist\nSource: A walk\nStory: The Lane in the Mist\nLast edited: \d{4}-\d\d-\d\d\n\nBecause\.\n$/,
    );
    expect(read(made.entries, 'The Lane in the Mist/Pictures.txt')).toMatch(
      /^\uFEFFPictures\n\nListed here, not included: the picture files themselves stay in BookLife\.\n\n- A cover · Cover · \d+ × \d+ · [\d.]+ [kKM]?B\n- Mara at the gate · Character · \d+ × \d+ · [\d.]+ [kKM]?B · of Mara Vale\n$/,
    );
    expect(read(made.entries, 'The Lane in the Mist/World/Caer Mist.txt')).toMatch(
      /^\uFEFFCaer Mist\n\nEntries: 2 entries\nStories set here: \d+\nLast edited: [\d-]+\n\nDescription\n\nFog\.\n\nRules\n\nNo iron\.\n$/,
    );
    expect(read(made.entries, 'The Lane in the Mist/World/Entries/Object · The Gate.txt')).toMatch(
      /^\uFEFFThe Gate\n\nKind: Object\nWithin: The Lane\nWorld: Caer Mist\nLast edited: [\d-]+\n$/,
    );
    expect(read(made.entries, 'The Lane in the Mist/World/Entries/Place · The Lane.txt')).toContain(
      'Kind: Place\nWorld: Caer Mist\n',
    );
  });

  it('keeps the whole bundle as data, with when and for whom', () => {
    const data = JSON.parse(read(made.entries, 'The Lane in the Mist/booklife.json')) as Record<
      string,
      unknown
    >;
    expect(data).toMatchObject({
      app: 'BookLife',
      version: 1,
      madeAt: '2026-11-01T09:30:00.000Z',
      writer: 'Rick',
      target: 'story',
    });
    expect(data.stories).toEqual([w.bundle]);
    expect(data.worlds).toEqual(w.worlds);
  });

  it('writes Markdown the same way, with headings marked and the prose escaped', () => {
    const asMd = exportFolder({ ...empty('story'), stories: [w.bundle], worlds: w.worlds }, md);
    expect(paths(asMd.entries)).toContain(
      'The Lane in the Mist/Manuscript/01 The Turning/01 Hostile Prose.md',
    );
    expect(paths(asMd.entries)).toContain('The Lane in the Mist/The Lane in the Mist.md');
    const scene = read(asMd.entries, 'The Lane in the Mist/Manuscript/01 The Turning/01 Hostile Prose.md');
    expect(
      scene.startsWith('# Hostile Prose\n\n**Chapter:** The Turning\\\n**Status:** First Draft\\\n'),
    ).toBe(true);
    expect(scene).toContain('\n\n## Summary\n\nThe mist comes down.\n\n## Goal\n\nUnsettle.\n\n* * *\n\n');
    expect(scene).toContain(
      "'; DROP TABLE scenes; -- \\<script\\>alert(1)\\</script\\> ../../etc/passwd\n\n\\# Not a heading\\\nShe waited.\n",
    );
    expect(scene).not.toMatch(/^\uFEFF/);
    expect(read(asMd.entries, 'The Lane in the Mist/Beat Sheet.md')).toContain(
      '\n\n## Act One · The World as It Is\n\n### Catalyst\n\n**Scene:** The Turning · Hostile Prose\n\nA letter arrives.\n',
    );
    expect(read(asMd.entries, 'The Lane in the Mist/Relationships.md')).toContain(
      '\n\n- Mara Vale · Rival · Tom Rook · Since the fair.\n',
    );
  });

  it('leaves out what the story does not have', () => {
    const bare = makeStory({ title: 'Bare' });
    const made = exportFolder(
      {
        ...empty('story'),
        stories: [
          {
            story: bare,
            chapters: [],
            characters: [],
            relationships: [],
            beats: [],
            notes: [],
            pictures: [],
          },
        ],
      },
      options,
    );
    expect(paths(made.entries)).toEqual([
      'Bare/About This Export.txt',
      'Bare/Story.txt',
      'Bare/booklife.json',
    ]);
    expect(read(made.entries, 'Bare/About This Export.txt')).toContain(
      'It Holds\n\n- 1 story: 0 chapters, 0 scenes, 0 words\n\nEvery file',
    );
    expect(read(made.entries, 'Bare/Story.txt')).not.toContain('Set in');
    expect(read(made.entries, 'Bare/Story.txt')).not.toContain('Synopsis');
  });
});

describe('names', () => {
  it('numbers chapters and scenes wide enough for the count, and makes clashing names unique', () => {
    expect(numbered(0, 3, 'One')).toBe('01 One');
    expect(numbered(9, 10, 'Ten')).toBe('10 Ten');
    expect(numbered(0, 100, 'One')).toBe('001 One');
    const story = makeStory({ title: 'Mist' });
    const chapter = makeChapter(story.id, { position: 1 });
    const scenes = [
      makeScene(chapter, { position: 1, title: 'The Gate' }),
      makeScene(chapter, { position: 2, title: 'the gate' }),
      makeScene(chapter, { position: 3, title: 'THE GATE' }),
    ];
    const made = exportFolder(
      {
        ...empty('stories'),
        stories: [
          {
            story,
            chapters: [{ ...chapter, scenes }],
            characters: [],
            relationships: [],
            beats: [],
            notes: [],
            pictures: [],
          },
          {
            story: makeStory({ title: 'mist' }),
            chapters: [],
            characters: [],
            relationships: [],
            beats: [],
            notes: [],
            pictures: [],
          },
          {
            story: makeStory({ title: 'MIST', archivedAt: madeAt.toISOString() }),
            chapters: [],
            characters: [],
            relationships: [],
            beats: [],
            notes: [],
            pictures: [],
          },
        ],
      },
      options,
    );
    expect(paths(made.entries)).toEqual([
      'BookLife Stories 2026-11-01/About This Export.txt',
      'BookLife Stories 2026-11-01/Mist/Story.txt',
      'BookLife Stories 2026-11-01/Mist/Mist.txt',
      'BookLife Stories 2026-11-01/Mist/Manuscript/01 Chapter 1/01 The Gate.txt',
      'BookLife Stories 2026-11-01/Mist/Manuscript/01 Chapter 1/02 The Gate.txt',
      // Spelt in capitals on purpose, so left so, as the editor shows it.
      'BookLife Stories 2026-11-01/Mist/Manuscript/01 Chapter 1/03 THE GATE.txt',
      'BookLife Stories 2026-11-01/Mist (2)/Story.txt',
      'BookLife Stories 2026-11-01/Put Away/MIST/Story.txt',
      'BookLife Stories 2026-11-01/booklife.json',
    ]);
  });

  it('makes a hostile title into a name every system takes, inside the folder', () => {
    const story = makeStory({ title: '../../etc/passwd: <CON>|"nul"' });
    const made = exportFolder(
      {
        ...empty('story'),
        stories: [
          { story, chapters: [], characters: [], relationships: [], beats: [], notes: [], pictures: [] },
        ],
      },
      options,
    );
    for (const path of paths(made.entries)) {
      expect(path).toMatch(/^Etc passwd CON nul\//);
      expect(path).not.toMatch(/\.\.|[<>:"\\|?*]/);
    }
    const unnamed = new Folder('txt');
    expect(unnamed.dir('', '', 'Story')).toBe('Story');
    expect(unnamed.dir('', '', 'Story')).toBe('Story (2)');
    expect(unnamed.dir('', 'con', 'Story')).toBe('con Story');
  });

  it('names the folders of everything for the day', () => {
    expect(rootName('stories', madeAt)).toBe('BookLife Stories 2026-11-01');
    expect(rootName('characters', madeAt)).toBe('BookLife Characters 2026-11-01');
    expect(rootName('everything', madeAt)).toBe('BookLife Export 2026-11-01');
  });
});

describe('everyone and one character', () => {
  const story = makeStory({ title: 'Mist' });
  const mara = makeCharacter(story.id, { name: 'Mara Vale', storyTitle: 'Mist', wants: 'Out.' });
  const tom = makeCharacter(story.id, { name: 'Tom Rook', storyTitle: 'Mist' });
  const sketch = makeCharacter(null, { name: 'A Stranger', tagline: 'At the door.' });
  const tie = makeRelationship(mara, tom, { kind: 'mentor' });
  const portrait = makePicture({
    storyId: story.id,
    characterId: tom.id,
    characterName: tom.name,
    title: 'Tom',
  });

  it('puts the sketches in one folder and each cast in its story’s', () => {
    const made = exportFolder(
      { ...empty('characters'), characters: [sketch, mara, tom], relationships: [tie], pictures: [portrait] },
      options,
    );
    expect(made.name).toBe('BookLife Characters 2026-11-01.zip');
    expect(paths(made.entries)).toEqual([
      'BookLife Characters 2026-11-01/About This Export.txt',
      'BookLife Characters 2026-11-01/Sketches/A Stranger.txt',
      'BookLife Characters 2026-11-01/Mist/Mara Vale.txt',
      'BookLife Characters 2026-11-01/Mist/Tom Rook.txt',
      'BookLife Characters 2026-11-01/booklife.json',
    ]);
    expect(read(made.entries, 'BookLife Characters 2026-11-01/Sketches/A Stranger.txt')).toContain(
      'Story: None yet: a sketch\nIn a line: At the door.\n',
    );
    expect(read(made.entries, 'BookLife Characters 2026-11-01/Mist/Tom Rook.txt')).toContain(
      'Ties\n\n- Mara Vale · Mentor\n\nPictures\n\n- Tom · ',
    );
    expect(read(made.entries, 'BookLife Characters 2026-11-01/About This Export.txt')).toContain(
      'What: Every character\n\nIt Holds\n\n- 3 characters\n- 1 tie\n- 1 picture (listed, not included)\n',
    );
  });

  it('is one file for one character, in either format', () => {
    const bundle = { ...empty('character'), characters: [mara], relationships: [tie], pictures: [] };
    const file = characterFile(bundle, options);
    expect(file).toEqual({
      name: 'Mara Vale.txt',
      type: 'text/plain;charset=utf-8',
      text: expect.stringContaining('\uFEFFMara Vale\n\nRole: Supporting\nStory: Mist\n'),
    });
    expect(file.text).toContain('\n\nWants\n\nOut.\n\nTies\n\n- Tom Rook · Mentor\n');
    const asMd = characterFile(bundle, md);
    expect(asMd.name).toBe('Mara Vale.md');
    expect(asMd.type).toBe('text/markdown;charset=utf-8');
    expect(asMd.text).toContain(
      '# Mara Vale\n\n**Role:** Supporting\\\n**Story:** Mist\\\n**Last edited:** ',
    );
    expect(asMd.text).toContain('\n\n## Wants\n\nOut.\n\n## Ties\n\n- Tom Rook · Mentor\n');
    expect(() => characterFile(empty('character'), options)).toThrow('no character');
  });
});

describe('the whole workshop', () => {
  it('holds the stories, the sketches, every world, the loose notes and pictures, and the goals', () => {
    const w = workshop();
    const other = makeWorld({ name: 'An Empty World' });
    const sketch = makeCharacter(null, { name: 'A Stranger' });
    const loose = makeNote({ title: 'Untied', body: 'A thought.' });
    const picture = makePicture({ title: 'Loose', kind: 'other' });
    const made = exportFolder(
      {
        target: 'everything',
        stories: [w.bundle],
        characters: [sketch],
        relationships: [],
        pictures: [picture],
        worlds: [...w.worlds, { world: other, entries: [] }],
        notes: [loose],
        goals: {
          timeZone: 'Europe/London',
          dailyTarget: 500,
          weeklyTarget: null,
          days: [
            { day: '2026-10-30', words: 120 },
            { day: '2026-10-31', words: 40 },
          ],
        },
      },
      options,
    );
    expect(made.name).toBe('BookLife Export 2026-11-01.zip');
    const found = paths(made.entries);
    expect(found.slice(0, 2)).toEqual([
      'BookLife Export 2026-11-01/About This Export.txt',
      'BookLife Export 2026-11-01/Stories/The Lane in the Mist/Story.txt',
    ]);
    expect(found).toContain(
      'BookLife Export 2026-11-01/Stories/The Lane in the Mist/Characters/Mara Vale.txt',
    );
    expect(found.slice(-9)).toEqual([
      'BookLife Export 2026-11-01/Characters/Sketches/A Stranger.txt',
      'BookLife Export 2026-11-01/Worlds/Caer Mist/World.txt',
      'BookLife Export 2026-11-01/Worlds/Caer Mist/Entries/Place · The Lane.txt',
      'BookLife Export 2026-11-01/Worlds/Caer Mist/Entries/Object · The Gate.txt',
      'BookLife Export 2026-11-01/Worlds/An Empty World/World.txt',
      'BookLife Export 2026-11-01/Pictures.txt',
      'BookLife Export 2026-11-01/Goals.txt',
      'BookLife Export 2026-11-01/Notebook/Untied.txt',
      'BookLife Export 2026-11-01/booklife.json',
    ]);
    expect(read(made.entries, 'BookLife Export 2026-11-01/Goals.txt')).toBe(
      '\uFEFFGoals\n\nDaily target: 500 words\nWeekly target: None\nTime zone: Europe/London\nDays written: 2\nWords added in all: 160\n\nEvery Day\n\n- 2026-10-30 · 120 words\n- 2026-10-31 · 40 words\n',
    );
    expect(read(made.entries, 'BookLife Export 2026-11-01/About This Export.txt')).toContain(
      'What: The whole workshop\n\nIt Holds\n\n- 1 story: 2 chapters, 3 scenes, 4 words\n- 3 characters\n- 1 tie\n- 1 beat\n- 2 notes\n- 3 pictures (listed, not included)\n- 2 worlds with 2 entries\n- the goals\n',
    );
  });

  it('is nearly empty for an empty workshop, goals and all', () => {
    const made = exportFolder(
      { ...empty('everything'), goals: { timeZone: 'UTC', dailyTarget: null, weeklyTarget: null, days: [] } },
      { ...options, writer: null },
    );
    expect(paths(made.entries)).toEqual([
      'BookLife Export 2026-11-01/About This Export.txt',
      'BookLife Export 2026-11-01/Goals.txt',
      'BookLife Export 2026-11-01/booklife.json',
    ]);
    const about = read(made.entries, 'BookLife Export 2026-11-01/About This Export.txt');
    expect(about).not.toContain('For:');
    expect(about).toContain('It Holds\n\n- the goals\n');
    expect(read(made.entries, 'BookLife Export 2026-11-01/Goals.txt')).toBe(
      '\uFEFFGoals\n\nDaily target: None\nWeekly target: None\nTime zone: UTC\nDays written: 0\nWords added in all: 0\n',
    );
  });
});

describe('renderDoc', () => {
  const doc: Doc = {
    title: '  A  title # ',
    blocks: [
      {
        kind: 'fields',
        fields: [
          ['Label', 'a value'],
          ['Lines', 'one\ntwo'],
        ],
      },
      { kind: 'heading', text: 'Heading', level: 2 },
      { kind: 'text', text: '  \n\nFirst.\r\nStill first.\n\n\n\nSecond.  \n' },
      { kind: 'heading', text: 'Deeper', level: 3 },
      { kind: 'list', items: ['- one', '# two'] },
      { kind: 'rule' },
      { kind: 'text', text: '' },
    ],
  };

  it('writes plain text with a byte-order mark, one blank line between parts, and nothing for empty text', () => {
    expect(renderDoc(doc, 'txt')).toBe(
      '\uFEFFA title #\n\nLabel: a value\nLines: one two\n\nHeading\n\nFirst.\nStill first.\n\nSecond.\n\nDeeper\n\n- - one\n- # two\n\n* * *\n',
    );
  });

  it('writes Markdown with every line kept from reading as anything but text', () => {
    expect(renderDoc(doc, 'md')).toBe(
      '# A title \\#\n\n**Label:** a value\\\n**Lines:** one two\n\n## Heading\n\nFirst.\\\nStill first.\n\nSecond.\n\n### Deeper\n\n- \\- one\n- \\# two\n\n* * *\n',
    );
  });
});

describe('describeTarget', () => {
  it('says what an export is of', () => {
    const w = workshop();
    expect(describeTarget({ ...empty('story'), stories: [w.bundle] })).toBe(
      'One story: The Lane in the Mist',
    );
    expect(describeTarget(empty('stories'))).toBe('Every story');
    expect(describeTarget({ ...empty('character'), characters: [w.mara] })).toBe('One character: Mara Vale');
    expect(describeTarget(empty('characters'))).toBe('Every character');
    expect(describeTarget(empty('everything'))).toBe('The whole workshop');
    expect(describeTarget(empty('story'))).toBe('One story: ');
  });
});

describe('the loose notes', () => {
  it('ride in every zip export under Notebook, so no jot is left behind', () => {
    const w = workshop();
    const loose = makeNote({ title: 'A stray thought', body: 'Keep it.' });
    const story = exportFolder(
      { ...empty('story'), stories: [w.bundle], worlds: w.worlds, notes: [loose] },
      options,
    );
    expect(paths(story.entries)).toContain('The Lane in the Mist/Notebook/A stray thought.txt');
    expect(paths(story.entries)).toContain('The Lane in the Mist/Notes/Why the lane is empty.txt');
    expect(read(story.entries, 'The Lane in the Mist/About This Export.txt')).toContain('- 2 notes\n');
    const everyone = exportFolder({ ...empty('characters'), characters: [w.mara], notes: [loose] }, options);
    expect(paths(everyone.entries)).toContain('BookLife Characters 2026-11-01/Notebook/A stray thought.txt');
    const stories = exportFolder({ ...empty('stories'), notes: [loose] }, options);
    expect(paths(stories.entries)).toEqual([
      'BookLife Stories 2026-11-01/About This Export.txt',
      'BookLife Stories 2026-11-01/Notebook/A stray thought.txt',
      'BookLife Stories 2026-11-01/booklife.json',
    ]);
    expect(read(stories.entries, 'BookLife Stories 2026-11-01/Notebook/A stray thought.txt')).toContain(
      'Keep it.',
    );
  });
});
