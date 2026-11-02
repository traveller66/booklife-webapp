import type { ZodType } from 'zod';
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
import { ExportError, type Issue } from './export.errors';
import { createExportRepository, type ExportRepository, type GoalsExport } from './export.repository';
import { ExportQuerySchema, type ExportTarget } from './export.schemas';

/**
 * The work of the export feature: validate the query, read what the target
 * needs, one table at a time, and hang every piece under what it belongs
 * to. The website turns the bundle into files; nothing here knows about
 * files or HTTP. Every piece is what its own feature's API would say, so an
 * export and the app never disagree about a word.
 */

/** A chapter with its scenes, prose included. */
export interface ExportChapter extends Chapter {
  scenes: Scene[];
}

/** A world with everything in it. */
export interface WorldBundle {
  world: World;
  entries: Entry[];
}

/** A story with everything it holds. */
export interface StoryBundle {
  story: Story;
  chapters: ExportChapter[];
  characters: Character[];
  relationships: Relationship[];
  beats: StoryBeat[];
  notes: Note[];
  /** Without their bytes: title, kind, size and who they show. */
  pictures: ArtSummary[];
}

/**
 * What an export holds. The lists outside `stories` hold only what no story
 * bundle holds: for a character export, the people asked for and their
 * ties; for the whole workshop, the sketches, the notes tied to no story
 * and the pictures kept with none. A story export's world rides in
 * `worlds`; the whole workshop brings every world and the goals.
 */
export interface ExportBundle {
  target: ExportTarget;
  stories: StoryBundle[];
  characters: Character[];
  relationships: Relationship[];
  pictures: ArtSummary[];
  worlds: WorldBundle[];
  notes: Note[];
  goals: GoalsExport | null;
}

export interface ExportService {
  /** The bundle the query asks for; `not_found` when the story or character it names is not this account's. */
  bundle(accountId: string, query: unknown): Promise<ExportBundle>;
}

/** The raw reads behind one or every story, before they are hung together. */
export interface StoryReads {
  stories: Story[];
  chapters: Chapter[];
  scenes: Scene[];
  characters: Character[];
  relationships: Relationship[];
  beats: StoryBeat[];
  notes: Note[];
  pictures: ArtSummary[];
}

export function createExportService(repository: ExportRepository = createExportRepository()): ExportService {
  /** Every story (or the one named) with all it holds, from one read per table. */
  async function readStories(accountId: string, storyId: string | null): Promise<StoryReads> {
    const stories = await repository.stories(accountId, storyId);
    // A story that is not this account's: nothing more is read.
    if (stories.length === 0 && storyId !== null) return empty();
    // Every note, whatever it is tied to: the ones tied to a story hang
    // under it, the rest ride loose in every export, so no jot is left behind.
    const notes = await repository.notes(accountId, null);
    if (stories.length === 0) return { ...empty(), notes };
    const filter = storyId === null ? {} : { storyId };
    return {
      stories,
      chapters: await repository.chapters(accountId, storyId),
      scenes: await repository.scenes(accountId, storyId),
      characters: await repository.characters(accountId, filter),
      relationships: await repository.relationships(accountId, storyId),
      beats: await repository.beats(accountId, storyId),
      notes,
      pictures: await repository.pictures(accountId, storyId),
    };
  }

  /** The notes tied to no story: in every export, so none is lost. */
  async function looseNotes(accountId: string): Promise<Note[]> {
    return (await repository.notes(accountId, null)).filter((note) => note.storyId === null);
  }

  /** Every world (or the one named) with its entries. */
  async function readWorlds(accountId: string, worldId: string | null): Promise<WorldBundle[]> {
    const worlds = await repository.worlds(accountId, worldId);
    if (worlds.length === 0) return [];
    const entries = await repository.entries(accountId, worldId);
    return worlds.map((world) => ({ world, entries: entries.filter((entry) => entry.worldId === world.id) }));
  }

  return {
    async bundle(accountId, query) {
      const { target, id } = parse(ExportQuerySchema, query, 'That is not an export BookLife can make.');
      switch (target) {
        case 'story': {
          const reads = await readStories(accountId, id!);
          const story = reads.stories[0];
          if (!story) throw new ExportError('not_found', 'No such story.');
          const worlds = story.worldId === null ? [] : await readWorlds(accountId, story.worldId);
          return { ...nothing(target), stories: bundleStories(reads), worlds, notes: loose(reads) };
        }
        case 'stories': {
          const reads = await readStories(accountId, null);
          // Only the worlds a story is set in: a world on its own is not story content.
          const placed = new Set(reads.stories.map((story) => story.worldId).filter((id) => id !== null));
          const worlds =
            placed.size === 0
              ? []
              : (await readWorlds(accountId, null)).filter((bundle) => placed.has(bundle.world.id));
          return { ...nothing(target), stories: bundleStories(reads), worlds, notes: loose(reads) };
        }
        case 'character': {
          const [character] = await repository.characters(accountId, { id: id! });
          if (!character) throw new ExportError('not_found', 'No such character.');
          // A sketch has no ties and no pictures: both need a story (V3, V9).
          const inStory = character.storyId !== null;
          const ties = inStory ? await repository.relationships(accountId, character.storyId) : [];
          const pictures = inStory ? await repository.pictures(accountId, character.storyId) : [];
          return {
            ...nothing(target),
            characters: [character],
            relationships: ties.filter((tie) => involves(tie, character.id)),
            pictures: pictures.filter((picture) => picture.characterId === character.id),
            notes: await looseNotes(accountId),
          };
        }
        case 'characters': {
          const characters = await repository.characters(accountId, {});
          const relationships = await repository.relationships(accountId, null);
          const pictures = await repository.pictures(accountId, null);
          return {
            ...nothing(target),
            characters,
            relationships,
            pictures: pictures.filter((picture) => picture.characterId !== null),
            notes: await looseNotes(accountId),
          };
        }
        case 'everything': {
          const reads = await readStories(accountId, null);
          return {
            target,
            stories: bundleStories(reads),
            characters: reads.characters.filter((character) => character.storyId === null),
            relationships: [],
            pictures: reads.pictures.filter((picture) => picture.storyId === null),
            worlds: await readWorlds(accountId, null),
            notes: loose(reads),
            goals: await repository.goals(accountId),
          };
        }
      }
    },
  };
}

/* ------------------------------------------------------------------ pure helpers */

/** Each story with its own chapters, cast, ties, beats, notes and pictures, in the order the stories came. Pure. */
export function bundleStories(reads: StoryReads): StoryBundle[] {
  return reads.stories.map((story) => {
    const of = <T extends { storyId: string | null }>(items: T[]) =>
      items.filter((item) => item.storyId === story.id);
    return {
      story,
      chapters: assembleChapters(of(reads.chapters), of(reads.scenes)),
      characters: of(reads.characters),
      relationships: of(reads.relationships),
      beats: of(reads.beats),
      notes: of(reads.notes),
      pictures: of(reads.pictures),
    };
  });
}

/**
 * Each scene under its chapter, both orders kept as given. A scene whose
 * chapter is not in the list is left out (it cannot happen through the
 * foreign key; this just never throws). Pure.
 */
export function assembleChapters(chapters: Chapter[], scenes: Scene[]): ExportChapter[] {
  const byChapter = new Map<string, ExportChapter>(
    chapters.map((chapter) => [chapter.id, { ...chapter, scenes: [] }]),
  );
  for (const scene of scenes) byChapter.get(scene.chapterId)?.scenes.push(scene);
  return [...byChapter.values()];
}

/** The notes read that are tied to no story. */
function loose(reads: StoryReads): Note[] {
  return reads.notes.filter((note) => note.storyId === null);
}

/** True when the character is one of the pair. */
function involves(tie: Relationship, characterId: string): boolean {
  return tie.characterA.id === characterId || tie.characterB.id === characterId;
}

function empty(): StoryReads {
  return {
    stories: [],
    chapters: [],
    scenes: [],
    characters: [],
    relationships: [],
    beats: [],
    notes: [],
    pictures: [],
  };
}

/** A bundle with nothing in it yet. */
function nothing(target: ExportTarget): ExportBundle {
  return {
    target,
    stories: [],
    characters: [],
    relationships: [],
    pictures: [],
    worlds: [],
    notes: [],
    goals: null,
  };
}

function parse<T>(schema: ZodType<T>, input: unknown, message: string): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issues: Issue[] = parsed.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  throw new ExportError('invalid', message, issues);
}

let defaultService: ExportService | undefined;

/** The service the route uses, built once on first use so `next build` needs no database. */
export function exportService(): ExportService {
  defaultService ??= createExportService();
  return defaultService;
}
