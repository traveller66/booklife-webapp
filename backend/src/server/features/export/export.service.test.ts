import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArtSummary } from '../art/art.repository';
import type { StoryBeat } from '../beats/beats.repository';
import type { Chapter } from '../chapters/chapters.repository';
import type { Character } from '../characters/characters.repository';
import type { Note } from '../notes/notes.repository';
import type { Relationship } from '../relationships/relationships.repository';
import type { Scene } from '../scenes/scenes.repository';
import type { Story } from '../stories/stories.repository';
import type { Entry } from '../world-entries/world-entries.repository';
import type { World } from '../worlds/worlds.repository';
import { ExportError } from './export.errors';
import type { ExportRepository, GoalsExport } from './export.repository';
import { assembleChapters, bundleStories, createExportService, exportService } from './export.service';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const MIST = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const OLD = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const CAER = '9c8b7a6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d';
const EMPTY = '1d2c3b4a-5f6e-4d7c-8b9a-0f1e2d3c4b5a';
const MARA = '2e3d4c5b-6a7f-4e8d-9c0b-1a2f3e4d5c6b';
const TOM = '3f4e5d6c-7b8a-4f9e-8d1c-2b3a4f5e6d7c';
const SKETCH = '4a5f6e7d-8c9b-4a0f-9e2d-3c4b5a6f7e8d';
const when = '2026-11-01T09:00:00.000Z';

const story = (id: string, over: Partial<Story> = {}): Story => ({
  id,
  worldId: null,
  title: 'Mist',
  kind: 'novel',
  status: 'idea',
  synopsis: '',
  targetWords: null,
  chapterCount: 0,
  wordCount: 0,
  archivedAt: null,
  createdAt: when,
  updatedAt: when,
  ...over,
});
const chapter = (id: string, storyId: string, position: number): Chapter => ({
  id,
  storyId,
  position,
  title: '',
  summary: '',
  createdAt: when,
  updatedAt: when,
});
const scene = (id: string, storyId: string, chapterId: string, position: number): Scene => ({
  id,
  storyId,
  chapterId,
  position,
  title: '',
  summary: '',
  goal: '',
  location: '',
  povCharacterId: null,
  tension: null,
  status: null,
  wordCount: 2,
  body: 'It began.',
  createdAt: when,
  updatedAt: when,
});
const character = (id: string, storyId: string | null, name: string): Character => ({
  id,
  storyId,
  storyTitle: storyId === null ? null : 'Mist',
  name,
  role: 'supporting',
  traits: '',
  backstory: '',
  arc: '',
  notes: '',
  tagline: '',
  appearance: '',
  voice: '',
  wants: '',
  fears: '',
  wound: '',
  secret: '',
  createdAt: when,
  updatedAt: when,
});
const tie = (id: string, storyId: string, a: string, b: string): Relationship => ({
  id,
  storyId,
  characterA: { id: a, name: 'A' },
  characterB: { id: b, name: 'B' },
  kind: 'rival',
  note: '',
  createdAt: when,
  updatedAt: when,
});
const beat = (id: string, storyId: string): StoryBeat => ({
  id,
  storyId,
  beat: 'catalyst',
  note: 'A letter.',
  sceneId: null,
  createdAt: when,
  updatedAt: when,
});
const note = (id: string, storyId: string | null): Note => ({
  id,
  storyId,
  storyTitle: storyId === null ? null : 'Mist',
  title: 'Why',
  body: 'Because.',
  source: '',
  tags: [],
  createdAt: when,
  updatedAt: when,
});
const picture = (id: string, storyId: string | null, characterId: string | null): ArtSummary => ({
  id,
  storyId,
  storyTitle: storyId === null ? null : 'Mist',
  characterId,
  characterName: characterId === null ? null : 'Mara',
  kind: 'other',
  title: 'A picture',
  altText: '',
  mimeType: 'image/webp',
  width: 10,
  height: 20,
  byteSize: 300,
  pagePosition: null,
  createdAt: when,
  updatedAt: when,
});
const world = (id: string, name: string): World => ({
  id,
  name,
  description: '',
  rules: '',
  entryCount: 0,
  storyCount: 0,
  createdAt: when,
  updatedAt: when,
});
const entry = (id: string, worldId: string): Entry => ({
  id,
  worldId,
  parentId: null,
  artAssetId: null,
  kind: 'location',
  name: 'The Lane',
  summary: '',
  body: '',
  createdAt: when,
  updatedAt: when,
});
const goals: GoalsExport = { timeZone: 'UTC', dailyTarget: 500, weeklyTarget: null, days: [] };

function fakeRepository() {
  const repo = {
    stories: vi.fn<ExportRepository['stories']>().mockResolvedValue([]),
    chapters: vi.fn<ExportRepository['chapters']>().mockResolvedValue([]),
    scenes: vi.fn<ExportRepository['scenes']>().mockResolvedValue([]),
    characters: vi.fn<ExportRepository['characters']>().mockResolvedValue([]),
    relationships: vi.fn<ExportRepository['relationships']>().mockResolvedValue([]),
    beats: vi.fn<ExportRepository['beats']>().mockResolvedValue([]),
    notes: vi.fn<ExportRepository['notes']>().mockResolvedValue([]),
    pictures: vi.fn<ExportRepository['pictures']>().mockResolvedValue([]),
    worlds: vi.fn<ExportRepository['worlds']>().mockResolvedValue([]),
    entries: vi.fn<ExportRepository['entries']>().mockResolvedValue([]),
    goals: vi.fn<ExportRepository['goals']>().mockResolvedValue(null),
  };
  return repo;
}

/** The workshop the fake answers with: two stories (one in a world), a sketch, and the rest. */
function fillWorkshop(repo: ReturnType<typeof fakeRepository>) {
  repo.stories.mockResolvedValue([story(MIST, { worldId: CAER }), story(OLD, { title: 'Old' })]);
  repo.chapters.mockResolvedValue([chapter('c1', MIST, 1), chapter('c2', OLD, 1)]);
  repo.scenes.mockResolvedValue([
    scene('s1', MIST, 'c1', 1),
    scene('s2', MIST, 'c1', 2),
    scene('s3', OLD, 'c2', 1),
  ]);
  repo.characters.mockResolvedValue([
    character(SKETCH, null, 'Sketch'),
    character(MARA, MIST, 'Mara'),
    character(TOM, MIST, 'Tom'),
  ]);
  repo.relationships.mockResolvedValue([tie('r1', MIST, MARA, TOM)]);
  repo.beats.mockResolvedValue([beat('b1', MIST), beat('b2', OLD)]);
  repo.notes.mockResolvedValue([note('n1', MIST), note('n2', null)]);
  repo.pictures.mockResolvedValue([
    picture('p1', MIST, MARA),
    picture('p2', null, null),
    picture('p3', OLD, null),
  ]);
  repo.worlds.mockResolvedValue([world(CAER, 'Caer'), world(EMPTY, 'Empty')]);
  repo.entries.mockResolvedValue([entry('e1', CAER)]);
  repo.goals.mockResolvedValue(goals);
}

async function failure(promise: Promise<unknown>): Promise<ExportError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ExportError);
    return error as ExportError;
  }
  throw new Error('expected the call to fail');
}

const calls = (repo: ReturnType<typeof fakeRepository>) =>
  Object.entries(repo)
    .filter(([, fn]) => fn.mock.calls.length > 0)
    .map(([name]) => name);

describe('export service', () => {
  let repo: ReturnType<typeof fakeRepository>;
  let service: ReturnType<typeof createExportService>;

  beforeEach(() => {
    repo = fakeRepository();
    service = createExportService(repo);
  });

  describe('the query', () => {
    it('refuses a query it does not understand, without touching the database', async () => {
      for (const query of [
        {},
        { target: 'all' },
        { target: 'story' },
        { target: 'story', id: '7' },
        { target: 'story', id: "' OR 1=1 --" },
        { target: 'everything', id: MIST },
        { target: 'everything', extra: 1 },
        undefined,
        'everything',
      ]) {
        const error = await failure(service.bundle(ACCOUNT, query));
        expect(error.code, JSON.stringify(query)).toBe('invalid');
        expect(error.message).toBe('That is not an export BookLife can make.');
        expect(error.issues.length).toBeGreaterThan(0);
      }
      expect(calls(repo)).toEqual([]);
    });
  });

  describe('one story', () => {
    it('reads the story and everything it holds, each read for that story only', async () => {
      fillWorkshop(repo);
      repo.stories.mockResolvedValue([story(MIST, { worldId: CAER })]);
      repo.worlds.mockResolvedValue([world(CAER, 'Caer')]);
      const bundle = await service.bundle(ACCOUNT, { target: 'story', id: MIST });
      expect(bundle.target).toBe('story');
      expect(bundle.stories).toHaveLength(1);
      const [mist] = bundle.stories;
      expect(mist!.story.id).toBe(MIST);
      expect(mist!.chapters.map((c) => [c.id, c.scenes.map((s) => s.id)])).toEqual([['c1', ['s1', 's2']]]);
      expect(mist!.characters.map((c) => c.id)).toEqual([MARA, TOM]);
      expect(mist!.relationships.map((r) => r.id)).toEqual(['r1']);
      expect(mist!.beats.map((b) => b.id)).toEqual(['b1']);
      expect(mist!.notes.map((n) => n.id)).toEqual(['n1']);
      expect(mist!.pictures.map((p) => p.id)).toEqual(['p1']);
      expect(bundle.worlds.map((w) => [w.world.id, w.entries.map((e) => e.id)])).toEqual([[CAER, ['e1']]]);
      expect(bundle.characters).toEqual([]);
      // The note tied to no story rides along: no jot is left behind.
      expect(bundle.notes.map((n) => n.id)).toEqual(['n2']);
      expect(bundle.goals).toBeNull();
      for (const fn of [
        repo.stories,
        repo.chapters,
        repo.scenes,
        repo.relationships,
        repo.beats,
        repo.pictures,
      ])
        expect(fn).toHaveBeenCalledWith(ACCOUNT, MIST);
      expect(repo.notes).toHaveBeenCalledWith(ACCOUNT, null);
      expect(repo.characters).toHaveBeenCalledWith(ACCOUNT, { storyId: MIST });
      expect(repo.worlds).toHaveBeenCalledWith(ACCOUNT, CAER);
      expect(repo.entries).toHaveBeenCalledWith(ACCOUNT, CAER);
      expect(repo.goals).not.toHaveBeenCalled();
    });

    it('reads no world for a story set in none', async () => {
      repo.stories.mockResolvedValue([story(MIST)]);
      const bundle = await service.bundle(ACCOUNT, { target: 'story', id: MIST });
      expect(bundle.worlds).toEqual([]);
      expect(repo.worlds).not.toHaveBeenCalled();
    });

    it('says not found when the story is not this account’s, after the one read', async () => {
      const error = await failure(service.bundle(ACCOUNT, { target: 'story', id: MIST }));
      expect(error.code).toBe('not_found');
      expect(error.message).toBe('No such story.');
      expect(calls(repo)).toEqual(['stories']);
    });
  });

  describe('every story', () => {
    it('reads the whole account once per table and hangs each piece under its story', async () => {
      fillWorkshop(repo);
      const bundle = await service.bundle(ACCOUNT, { target: 'stories' });
      expect(bundle.stories.map((b) => b.story.id)).toEqual([MIST, OLD]);
      const [mist, old] = bundle.stories;
      expect(old!.chapters.map((c) => c.scenes.map((s) => s.id))).toEqual([['s3']]);
      expect(old!.characters).toEqual([]);
      expect(old!.beats.map((b) => b.id)).toEqual(['b2']);
      expect(old!.pictures.map((p) => p.id)).toEqual(['p3']);
      expect(mist!.characters.map((c) => c.id)).toEqual([MARA, TOM]);
      // The sketch and the loose picture belong to no story, so an export of stories leaves them out;
      // the untied note comes along, since no note may be lost.
      expect(bundle.characters).toEqual([]);
      expect(bundle.notes.map((n) => n.id)).toEqual(['n2']);
      expect(bundle.pictures).toEqual([]);
      // Only the world a story is set in.
      expect(bundle.worlds.map((w) => w.world.id)).toEqual([CAER]);
      expect(bundle.goals).toBeNull();
      for (const fn of [
        repo.stories,
        repo.chapters,
        repo.scenes,
        repo.relationships,
        repo.beats,
        repo.notes,
        repo.pictures,
        repo.worlds,
        repo.entries,
      ])
        expect(fn).toHaveBeenCalledWith(ACCOUNT, null);
      expect(repo.characters).toHaveBeenCalledWith(ACCOUNT, {});
    });

    it('reads only the notes for a shelf with no stories, and no worlds when none is set in one', async () => {
      repo.notes.mockResolvedValue([note('n2', null)]);
      expect(await service.bundle(ACCOUNT, { target: 'stories' })).toMatchObject({
        stories: [],
        worlds: [],
        notes: [note('n2', null)],
      });
      expect(calls(repo)).toEqual(['stories', 'notes']);
      repo.stories.mockResolvedValue([story(MIST)]);
      await service.bundle(ACCOUNT, { target: 'stories' });
      expect(repo.worlds).not.toHaveBeenCalled();
    });
  });

  describe('one character', () => {
    it('reads the person, the ties they are in and the pictures of them', async () => {
      repo.characters.mockResolvedValue([character(MARA, MIST, 'Mara')]);
      repo.relationships.mockResolvedValue([tie('r1', MIST, MARA, TOM), tie('r2', MIST, TOM, SKETCH)]);
      repo.pictures.mockResolvedValue([picture('p1', MIST, MARA), picture('p3', MIST, null)]);
      repo.notes.mockResolvedValue([note('n1', MIST), note('n2', null)]);
      const bundle = await service.bundle(ACCOUNT, { target: 'character', id: MARA });
      expect(bundle.target).toBe('character');
      expect(bundle.characters.map((c) => c.id)).toEqual([MARA]);
      expect(bundle.relationships.map((r) => r.id)).toEqual(['r1']);
      expect(bundle.pictures.map((p) => p.id)).toEqual(['p1']);
      expect(bundle.notes.map((n) => n.id)).toEqual(['n2']);
      expect(bundle.stories).toEqual([]);
      expect(repo.characters).toHaveBeenCalledWith(ACCOUNT, { id: MARA });
      expect(repo.relationships).toHaveBeenCalledWith(ACCOUNT, MIST);
      expect(repo.pictures).toHaveBeenCalledWith(ACCOUNT, MIST);
      expect(repo.notes).toHaveBeenCalledWith(ACCOUNT, null);
    });

    it('reads no ties and no pictures for a sketch, which can have neither, but the loose notes still', async () => {
      repo.characters.mockResolvedValue([character(SKETCH, null, 'Sketch')]);
      const bundle = await service.bundle(ACCOUNT, { target: 'character', id: SKETCH });
      expect(bundle.characters.map((c) => c.id)).toEqual([SKETCH]);
      expect(bundle.relationships).toEqual([]);
      expect(bundle.pictures).toEqual([]);
      expect(calls(repo)).toEqual(['characters', 'notes']);
    });

    it('says not found when the character is not this account’s', async () => {
      const error = await failure(service.bundle(ACCOUNT, { target: 'character', id: MARA }));
      expect(error.code).toBe('not_found');
      expect(error.message).toBe('No such character.');
      expect(calls(repo)).toEqual(['characters']);
    });
  });

  describe('everyone', () => {
    it('reads everyone, every tie, and the pictures that show someone', async () => {
      fillWorkshop(repo);
      const bundle = await service.bundle(ACCOUNT, { target: 'characters' });
      expect(bundle.characters.map((c) => c.id)).toEqual([SKETCH, MARA, TOM]);
      expect(bundle.relationships.map((r) => r.id)).toEqual(['r1']);
      expect(bundle.pictures.map((p) => p.id)).toEqual(['p1']);
      expect(bundle.stories).toEqual([]);
      expect(bundle.worlds).toEqual([]);
      expect(repo.characters).toHaveBeenCalledWith(ACCOUNT, {});
      expect(repo.relationships).toHaveBeenCalledWith(ACCOUNT, null);
      expect(repo.pictures).toHaveBeenCalledWith(ACCOUNT, null);
      expect(bundle.notes.map((n) => n.id)).toEqual(['n2']);
      expect(calls(repo).sort()).toEqual(['characters', 'notes', 'pictures', 'relationships']);
    });
  });

  describe('everything', () => {
    it('reads the whole workshop: the stories, what belongs to none, every world, and the goals', async () => {
      fillWorkshop(repo);
      const bundle = await service.bundle(ACCOUNT, { target: 'everything' });
      expect(bundle.target).toBe('everything');
      expect(bundle.stories.map((b) => b.story.id)).toEqual([MIST, OLD]);
      expect(bundle.characters.map((c) => c.id)).toEqual([SKETCH]);
      expect(bundle.relationships).toEqual([]);
      expect(bundle.notes.map((n) => n.id)).toEqual(['n2']);
      expect(bundle.pictures.map((p) => p.id)).toEqual(['p2']);
      expect(bundle.worlds.map((w) => w.world.id)).toEqual([CAER, EMPTY]);
      expect(bundle.goals).toEqual(goals);
      expect(repo.goals).toHaveBeenCalledWith(ACCOUNT);
      expect(calls(repo)).toHaveLength(11);
    });

    it('is an empty workshop with its goals when nothing has been written', async () => {
      repo.goals.mockResolvedValue(goals);
      const bundle = await service.bundle(ACCOUNT, { target: 'everything' });
      expect(bundle).toEqual({
        target: 'everything',
        stories: [],
        characters: [],
        relationships: [],
        pictures: [],
        worlds: [],
        notes: [],
        goals,
      });
      expect(calls(repo).sort()).toEqual(['goals', 'notes', 'stories', 'worlds']);
    });
  });
});

describe('bundleStories', () => {
  it('hangs each piece under its story, in the order the stories came, and leaves nothing of another story', () => {
    const bundles = bundleStories({
      stories: [story(OLD), story(MIST)],
      chapters: [chapter('c1', MIST, 1), chapter('c2', OLD, 1)],
      scenes: [scene('s1', MIST, 'c1', 1)],
      characters: [character(MARA, MIST, 'Mara'), character(SKETCH, null, 'Sketch')],
      relationships: [tie('r1', MIST, MARA, TOM)],
      beats: [beat('b2', OLD)],
      notes: [note('n2', null)],
      pictures: [picture('p3', OLD, null)],
    });
    expect(bundles.map((b) => b.story.id)).toEqual([OLD, MIST]);
    expect(bundles[0]).toMatchObject({
      chapters: [{ id: 'c2', scenes: [] }],
      characters: [],
      relationships: [],
      beats: [{ id: 'b2' }],
      notes: [],
      pictures: [{ id: 'p3' }],
    });
    expect(bundles[1]).toMatchObject({
      chapters: [{ id: 'c1', scenes: [{ id: 's1' }] }],
      characters: [{ id: MARA }],
      relationships: [{ id: 'r1' }],
      beats: [],
      notes: [],
      pictures: [],
    });
  });
});

describe('assembleChapters', () => {
  it('keeps both orders as given and leaves out a scene whose chapter is not in the list', () => {
    const chapters = assembleChapters(
      [chapter('c2', MIST, 2), chapter('c1', MIST, 1)],
      [
        scene('s3', MIST, 'c2', 1),
        scene('s1', MIST, 'c1', 1),
        scene('s2', MIST, 'c1', 2),
        scene('s9', MIST, 'gone', 1),
      ],
    );
    expect(chapters.map((c) => [c.id, c.scenes.map((s) => s.id)])).toEqual([
      ['c2', ['s3']],
      ['c1', ['s1', 's2']],
    ]);
  });

  it('is empty for no chapters', () => {
    expect(assembleChapters([], [scene('s1', MIST, 'c1', 1)])).toEqual([]);
  });
});

describe('exportService', () => {
  it('builds the default service once', () => {
    expect(exportService()).toBe(exportService());
  });
});
