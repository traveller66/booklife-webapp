import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import { toSummary as toPicture, type ArtSummary } from '../art/art.repository';
import { toStoryBeat, type StoryBeat } from '../beats/beats.repository';
import { toChapter, type Chapter } from '../chapters/chapters.repository';
import { toCharacter, type Character } from '../characters/characters.repository';
import type { WordsOnDay } from '../goals/goals.days';
import { toNote, type Note } from '../notes/notes.repository';
import { toRelationship, type Relationship } from '../relationships/relationships.repository';
import { toScene, type Scene } from '../scenes/scenes.repository';
import { toStory, type Story } from '../stories/stories.repository';
import { toEntry, type Entry } from '../world-entries/world-entries.repository';
import { toWorld, type World } from '../worlds/worlds.repository';

/**
 * The reads an export is made from: one query per table, each returning
 * every row of the account or only one story's (or world's), so a whole
 * workshop costs a dozen queries however much it holds, and no list is cut
 * short the way a page is. Every query is static text with numbered
 * parameters and names the account; the optional filter is
 * `($2::uuid IS NULL OR …)` so the statement never changes shape. Rows are
 * mapped by the owning feature's own mapper, so an export says exactly what
 * that feature's API says. Nothing here writes.
 */

/** The writer's targets and every day they wrote, for the whole-workshop export. */
export interface GoalsExport {
  timeZone: string;
  dailyTarget: number | null;
  weeklyTarget: number | null;
  /** Every day with words, oldest first. */
  days: WordsOnDay[];
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

/** Which characters: one story's cast, one person, or (neither) everyone, sketches included. */
export interface CharacterFilter {
  storyId?: string;
  id?: string;
}

export interface ExportRepository {
  /** Every story of the account, put-away ones last, by title; or only the one named. */
  stories(accountId: string, storyId: string | null): Promise<Story[]>;
  /** Every chapter, by story and position; or one story's. */
  chapters(accountId: string, storyId: string | null): Promise<Chapter[]>;
  /** Every scene with its prose, by chapter and position; or one story's. */
  scenes(accountId: string, storyId: string | null): Promise<Scene[]>;
  /** By name. See CharacterFilter. */
  characters(accountId: string, filter: CharacterFilter): Promise<Character[]>;
  /** Every tie, or one story's, by the names on each end. */
  relationships(accountId: string, storyId: string | null): Promise<Relationship[]>;
  /** Every beat with a note or a scene, or one story's. */
  beats(accountId: string, storyId: string | null): Promise<StoryBeat[]>;
  /** Every note with its whole body, newest edit first, or one story's. */
  notes(accountId: string, storyId: string | null): Promise<Note[]>;
  /** Every picture (without its bytes), a story's pages first, or one story's. */
  pictures(accountId: string, storyId: string | null): Promise<ArtSummary[]>;
  /** Every world, by name; or only the one named. */
  worlds(accountId: string, worldId: string | null): Promise<World[]>;
  /** Every entry with its write-up, by world, kind and name; or one world's. */
  entries(accountId: string, worldId: string | null): Promise<Entry[]>;
  /** The targets and every writing day. Null when there is no such account. */
  goals(accountId: string): Promise<GoalsExport | null>;
}

export function createExportRepository(given?: Queryable): ExportRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;
  return {
    async stories(accountId, storyId) {
      const { rows } = await db.query<Parameters<typeof toStory>[0]>(
        `SELECT s.id, s.world_id, s.title, s.kind, s.status, s.synopsis, s.target_words,
                (SELECT count(*)::int FROM chapters c WHERE c.story_id = s.id) AS chapter_count,
                (SELECT COALESCE(sum(word_count), 0)::int FROM scenes sc WHERE sc.story_id = s.id) AS word_count,
                s.archived_at, s.created_at, s.updated_at
           FROM stories s
          WHERE s.account_id = $1 AND ($2::uuid IS NULL OR s.id = $2::uuid)
          ORDER BY s.archived_at IS NOT NULL, lower(s.title), s.id`,
        [accountId, storyId],
      );
      return rows.map(toStory);
    },

    async chapters(accountId, storyId) {
      const { rows } = await db.query<Parameters<typeof toChapter>[0]>(
        `SELECT id, story_id, position, title, summary, created_at, updated_at
           FROM chapters
          WHERE account_id = $1 AND ($2::uuid IS NULL OR story_id = $2::uuid)
          ORDER BY story_id, position, id`,
        [accountId, storyId],
      );
      return rows.map(toChapter);
    },

    async scenes(accountId, storyId) {
      const { rows } = await db.query<Parameters<typeof toScene>[0]>(
        `SELECT s.id, s.story_id, s.chapter_id, s.position, s.title, s.summary, s.goal, s.location, s.pov_character_id,
                s.tension, s.status, s.body, s.word_count, s.created_at, s.updated_at
           FROM scenes s
           JOIN chapters c ON c.id = s.chapter_id
          WHERE s.account_id = $1 AND ($2::uuid IS NULL OR s.story_id = $2::uuid)
          ORDER BY s.story_id, c.position, s.position, s.id`,
        [accountId, storyId],
      );
      return rows.map(toScene);
    },

    async characters(accountId, filter) {
      const { rows } = await db.query<Parameters<typeof toCharacter>[0]>(
        `SELECT c.id, c.story_id, s.title AS story_title, c.name, c.role, c.traits, c.backstory, c.arc, c.notes,
                c.tagline, c.appearance, c.voice, c.wants, c.fears, c.wound, c.secret, c.created_at, c.updated_at
           FROM characters c
           LEFT JOIN stories s ON s.id = c.story_id AND s.account_id = c.account_id
          WHERE c.account_id = $1
            AND ($2::uuid IS NULL OR c.story_id = $2::uuid)
            AND ($3::uuid IS NULL OR c.id = $3::uuid)
          ORDER BY lower(c.name), c.id`,
        [accountId, filter.storyId ?? null, filter.id ?? null],
      );
      return rows.map(toCharacter);
    },

    async relationships(accountId, storyId) {
      const { rows } = await db.query<Parameters<typeof toRelationship>[0]>(
        `SELECT r.id, r.story_id, r.character_a, ca.name AS name_a, r.character_b, cb.name AS name_b,
                r.kind, r.note, r.created_at, r.updated_at
           FROM character_relationships r
           JOIN characters ca ON ca.id = r.character_a
           JOIN characters cb ON cb.id = r.character_b
          WHERE r.account_id = $1 AND ($2::uuid IS NULL OR r.story_id = $2::uuid)
          ORDER BY lower(ca.name), lower(cb.name), r.id`,
        [accountId, storyId],
      );
      return rows.map(toRelationship);
    },

    async beats(accountId, storyId) {
      const { rows } = await db.query<Parameters<typeof toStoryBeat>[0]>(
        `SELECT id, story_id, beat, note, scene_id, created_at, updated_at
           FROM story_beats
          WHERE account_id = $1 AND ($2::uuid IS NULL OR story_id = $2::uuid)
          ORDER BY story_id, beat, id`,
        [accountId, storyId],
      );
      return rows.map(toStoryBeat);
    },

    async notes(accountId, storyId) {
      const { rows } = await db.query<Parameters<typeof toNote>[0]>(
        `SELECT n.id, n.story_id, s.title AS story_title, n.title, n.body, n.source, n.tags, n.created_at, n.updated_at
           FROM notes n
           LEFT JOIN stories s ON s.id = n.story_id AND s.account_id = n.account_id
          WHERE n.account_id = $1 AND ($2::uuid IS NULL OR n.story_id = $2::uuid)
          ORDER BY n.updated_at DESC, n.id`,
        [accountId, storyId],
      );
      return rows.map(toNote);
    },

    async pictures(accountId, storyId) {
      const { rows } = await db.query<Parameters<typeof toPicture>[0]>(
        `SELECT a.id, a.story_id, s.title AS story_title, a.character_id, c.name AS character_name,
                a.kind, a.title, a.alt_text, a.mime_type, a.width, a.height, a.byte_size, a.page_position,
                a.created_at, a.updated_at
           FROM art_assets a
           LEFT JOIN stories s ON s.id = a.story_id AND s.account_id = a.account_id
           LEFT JOIN characters c ON c.id = a.character_id AND c.account_id = a.account_id
          WHERE a.account_id = $1 AND ($2::uuid IS NULL OR a.story_id = $2::uuid)
          ORDER BY a.story_id, a.page_position NULLS LAST, a.created_at DESC, a.id`,
        [accountId, storyId],
      );
      return rows.map(toPicture);
    },

    async worlds(accountId, worldId) {
      const { rows } = await db.query<Parameters<typeof toWorld>[0]>(
        `SELECT w.id, w.name, w.description, w.rules,
                (SELECT count(*)::int FROM world_entries e WHERE e.world_id = w.id) AS entry_count,
                (SELECT count(*)::int FROM stories s WHERE s.world_id = w.id) AS story_count,
                w.created_at, w.updated_at
           FROM worlds w
          WHERE w.account_id = $1 AND ($2::uuid IS NULL OR w.id = $2::uuid)
          ORDER BY lower(w.name), w.id`,
        [accountId, worldId],
      );
      return rows.map(toWorld);
    },

    async entries(accountId, worldId) {
      const { rows } = await db.query<Parameters<typeof toEntry>[0]>(
        `SELECT id, world_id, parent_id, art_asset_id, kind, name, summary, body, created_at, updated_at
           FROM world_entries
          WHERE account_id = $1 AND ($2::uuid IS NULL OR world_id = $2::uuid)
          ORDER BY world_id, kind, lower(name), id`,
        [accountId, worldId],
      );
      return rows.map(toEntry);
    },

    async goals(accountId) {
      const settings = await db.query<{
        time_zone: string;
        daily_word_target: number | null;
        weekly_word_target: number | null;
      }>('SELECT time_zone, daily_word_target, weekly_word_target FROM accounts WHERE id = $1', [accountId]);
      const row = settings.rows[0];
      if (!row) return null;
      // Days travel as 'YYYY-MM-DD' text, as the goals feature reads them: a
      // JavaScript Date would move them into the server's own time zone.
      const days = await db.query<WordsOnDay>(
        `SELECT day::text AS day, words_added AS words
           FROM writing_days
          WHERE account_id = $1
          ORDER BY day`,
        [accountId],
      );
      return {
        timeZone: row.time_zone,
        dailyTarget: row.daily_word_target,
        weeklyTarget: row.weekly_word_target,
        days: days.rows,
      };
    },
  };
}
