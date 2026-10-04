import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import { toSceneSummary, type SceneSummary, type SceneSummaryRow } from '../scenes/scenes.repository';
import type { CreateChapterInput, UpdateChapterInput } from './chapters.schemas';

/**
 * The SQL for chapters, and nothing else, plus the one read that spans both
 * tables: the manuscript, every chapter of a story with its scenes (without
 * their prose). Every query is static text with numbered parameters; a
 * partial update uses COALESCE so the statement never changes shape. Every
 * query names the account, so one account's rows are invisible to another
 * whatever the service passes. A new chapter goes to the end of the story;
 * the order of a story's chapters is set in one statement.
 */

/** What the rest of the app sees: camelCase, dates as ISO strings, no account id. */
export interface Chapter {
  id: string;
  storyId: string;
  position: number;
  title: string;
  summary: string;
  createdAt: string;
  updatedAt: string;
}

/** A chapter with its scenes, as the manuscript tree shows it. */
export interface ManuscriptChapter extends Chapter {
  scenes: SceneSummary[];
  /** The sum of its scenes' word counts. */
  wordCount: number;
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

interface ChapterRow {
  id: string;
  story_id: string;
  position: number;
  title: string;
  summary: string;
  created_at: Date;
  updated_at: Date;
}

export interface ChaptersRepository {
  /** Every chapter of a story in order, each with its scenes in order. Empty for a story with none, and for no story at all. */
  manuscript(accountId: string, storyId: string): Promise<ManuscriptChapter[]>;
  /** True when the story belongs to the account; the service asks when a read came back empty. */
  storyExists(accountId: string, storyId: string): Promise<boolean>;
  get(accountId: string, id: string): Promise<Chapter | null>;
  /** Appends to the story. Returns null when the story is not this account's. */
  create(accountId: string, storyId: string, input: CreateChapterInput): Promise<Chapter | null>;
  /** Returns null when no such chapter belongs to the account. */
  update(accountId: string, id: string, patch: UpdateChapterInput): Promise<Chapter | null>;
  /** True when a row was deleted. Its scenes go with it (V4). */
  remove(accountId: string, id: string): Promise<boolean>;
  /**
   * Renumbers the story's chapters 1..n in the order given, in one statement
   * that does nothing unless the list names every chapter of the story
   * exactly once. Returns how many rows were renumbered.
   */
  reorder(accountId: string, storyId: string, order: string[]): Promise<number>;
}

export function createChaptersRepository(given?: Queryable): ChaptersRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;
  return {
    async manuscript(accountId, storyId) {
      const chapters = await db.query<ChapterRow>(
        `SELECT id, story_id, position, title, summary, created_at, updated_at
           FROM chapters
          WHERE story_id = $1 AND account_id = $2
          ORDER BY position, id`,
        [storyId, accountId],
      );
      const scenes = await db.query<SceneSummaryRow>(
        `SELECT id, story_id, chapter_id, position, title, summary, goal, location, pov_character_id, tension,
                word_count, created_at, updated_at
           FROM scenes
          WHERE story_id = $1 AND account_id = $2
          ORDER BY position, id`,
        [storyId, accountId],
      );
      return assembleManuscript(chapters.rows.map(toChapter), scenes.rows.map(toSceneSummary));
    },

    async storyExists(accountId, storyId) {
      const { rows } = await db.query('SELECT 1 FROM stories WHERE id = $1 AND account_id = $2', [
        storyId,
        accountId,
      ]);
      return rows.length > 0;
    },

    async get(accountId, id) {
      const { rows } = await db.query<ChapterRow>(
        `SELECT id, story_id, position, title, summary, created_at, updated_at
           FROM chapters
          WHERE id = $1 AND account_id = $2`,
        [id, accountId],
      );
      return rows[0] ? toChapter(rows[0]) : null;
    },

    async create(accountId, storyId, input) {
      // The story row supplies the next position; no row means no such story
      // for this account.
      const { rows } = await db.query<ChapterRow>(
        `INSERT INTO chapters (account_id, story_id, position, title, summary)
         SELECT $1, s.id, COALESCE((SELECT max(position) FROM chapters WHERE story_id = s.id), 0) + 1, $3::text, $4::text
           FROM stories s
          WHERE s.id = $2 AND s.account_id = $1
         RETURNING id, story_id, position, title, summary, created_at, updated_at`,
        [accountId, storyId, input.title, input.summary],
      );
      return rows[0] ? toChapter(rows[0]) : null;
    },

    async update(accountId, id, patch) {
      const { rows } = await db.query<ChapterRow>(
        `UPDATE chapters
            SET title   = COALESCE($3, title),
                summary = COALESCE($4, summary)
          WHERE id = $1 AND account_id = $2
          RETURNING id, story_id, position, title, summary, created_at, updated_at`,
        [id, accountId, patch.title ?? null, patch.summary ?? null],
      );
      return rows[0] ? toChapter(rows[0]) : null;
    },

    async remove(accountId, id) {
      const result = await db.query('DELETE FROM chapters WHERE id = $1 AND account_id = $2', [
        id,
        accountId,
      ]);
      return (result.rowCount ?? 0) > 0;
    },

    async reorder(accountId, storyId, order) {
      // `valid` is true only when the list names every chapter of the story
      // exactly once; otherwise no row changes. The deferred unique key on
      // (story_id, position) lets the renumbering pass through duplicates.
      const result = await db.query(
        `WITH wanted AS (
           SELECT id, ordinality::integer AS position
             FROM unnest($3::uuid[]) WITH ORDINALITY AS o(id, ordinality)
         ),
         valid AS (
           SELECT (SELECT count(*) FROM chapters WHERE story_id = $1 AND account_id = $2)
                  = (SELECT count(*) FROM wanted)
              AND (SELECT count(DISTINCT id) FROM wanted) = (SELECT count(*) FROM wanted)
              AND NOT EXISTS (
                    SELECT 1 FROM wanted w
                     WHERE NOT EXISTS (SELECT 1 FROM chapters c WHERE c.id = w.id AND c.story_id = $1 AND c.account_id = $2)
                  ) AS ok
         )
         UPDATE chapters c
            SET position = w.position
           FROM wanted w, valid v
          WHERE c.id = w.id AND c.story_id = $1 AND c.account_id = $2 AND v.ok`,
        [storyId, accountId, order],
      );
      return result.rowCount ?? 0;
    },
  };
}

/**
 * Hangs each scene under its chapter, keeping both orders as given, and sums
 * the words. A scene whose chapter is not in the list is left out (it cannot
 * happen through the foreign key; this just never throws). Pure.
 */
export function assembleManuscript(chapters: Chapter[], scenes: SceneSummary[]): ManuscriptChapter[] {
  const byChapter = new Map<string, ManuscriptChapter>(
    chapters.map((chapter) => [chapter.id, { ...chapter, scenes: [], wordCount: 0 }]),
  );
  for (const scene of scenes) {
    const chapter = byChapter.get(scene.chapterId);
    if (!chapter) continue;
    chapter.scenes.push(scene);
    chapter.wordCount += scene.wordCount;
  }
  return [...byChapter.values()];
}

export function toChapter(row: ChapterRow): Chapter {
  return {
    id: row.id,
    storyId: row.story_id,
    position: row.position,
    title: row.title,
    summary: row.summary,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
