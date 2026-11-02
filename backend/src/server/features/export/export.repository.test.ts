import { describe, expect, it, vi } from 'vitest';
import { createExportRepository, type Queryable } from './export.repository';

/**
 * The repository's own logic, with a fake database: the parameters sent
 * for each read, the mapping through each feature's own mapper, the goals
 * read, and the default pool. The SQL itself is proven in
 * export.repository.integration.test.ts against a real Postgres.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const WORLD = '9c8b7a6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d';

const sharedPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
vi.mock('@/server/db/pool', () => ({ getPool: () => sharedPool }));

function fakeDb(...results: unknown[]) {
  const query = vi.fn();
  for (const result of results) query.mockResolvedValueOnce(result);
  query.mockResolvedValue({ rows: [] });
  return { db: { query } as unknown as Queryable, query };
}

const when = new Date('2026-11-01T09:00:00Z');
const iso = when.toISOString();

/** The parameters of the n-th query (counting from 1). */
const sent = (query: ReturnType<typeof vi.fn>, call = 1) => query.mock.calls[call - 1]![1];
/** The SQL of the n-th query. */
const sql = (query: ReturnType<typeof vi.fn>, call = 1) => String(query.mock.calls[call - 1]![0]);

describe('the export repository', () => {
  it('reads every story of the account, or one, through the stories mapper', async () => {
    const { db, query } = fakeDb({
      rows: [
        {
          id: ID,
          world_id: WORLD,
          title: 'Mist',
          kind: 'novel',
          status: 'drafting',
          synopsis: 'Fog.',
          target_words: 80000,
          chapter_count: 2,
          word_count: 1200,
          archived_at: null,
          created_at: when,
          updated_at: when,
        },
      ],
    });
    const repo = createExportRepository(db);
    expect(await repo.stories(ACCOUNT, null)).toEqual([
      {
        id: ID,
        worldId: WORLD,
        title: 'Mist',
        kind: 'novel',
        status: 'drafting',
        synopsis: 'Fog.',
        targetWords: 80000,
        chapterCount: 2,
        wordCount: 1200,
        archivedAt: null,
        createdAt: iso,
        updatedAt: iso,
      },
    ]);
    expect(sent(query)).toEqual([ACCOUNT, null]);
    expect(sql(query)).toMatch(/\$2::uuid IS NULL OR s\.id = \$2::uuid/);
    await repo.stories(ACCOUNT, STORY);
    expect(sent(query, 2)).toEqual([ACCOUNT, STORY]);
  });

  it('reads chapters and scenes (prose included) for the account or one story', async () => {
    const { db, query } = fakeDb(
      {
        rows: [
          {
            id: ID,
            story_id: STORY,
            position: 1,
            title: 'One',
            summary: '',
            created_at: when,
            updated_at: when,
          },
        ],
      },
      {
        rows: [
          {
            id: WORLD,
            story_id: STORY,
            chapter_id: ID,
            position: 1,
            title: '',
            summary: '',
            goal: '',
            location: '',
            pov_character_id: null,
            tension: 3,
            status: 'first_draft',
            body: 'The mist came down.',
            word_count: 4,
            created_at: when,
            updated_at: when,
          },
        ],
      },
    );
    const repo = createExportRepository(db);
    expect(await repo.chapters(ACCOUNT, STORY)).toEqual([
      { id: ID, storyId: STORY, position: 1, title: 'One', summary: '', createdAt: iso, updatedAt: iso },
    ]);
    expect(sent(query, 1)).toEqual([ACCOUNT, STORY]);
    const [scene] = await repo.scenes(ACCOUNT, null);
    expect(scene).toMatchObject({
      id: WORLD,
      storyId: STORY,
      chapterId: ID,
      tension: 3,
      status: 'first_draft',
      body: 'The mist came down.',
      wordCount: 4,
      createdAt: iso,
    });
    expect(sent(query, 2)).toEqual([ACCOUNT, null]);
    expect(sql(query, 2)).toMatch(/body/);
  });

  it('reads characters by story, by id, or everyone, through the characters mapper', async () => {
    const { db, query } = fakeDb({
      rows: [
        {
          id: ID,
          story_id: null,
          story_title: null,
          name: 'Mara',
          role: 'protagonist',
          traits: '',
          backstory: '',
          arc: '',
          notes: '',
          tagline: 'A line.',
          appearance: '',
          voice: '',
          wants: '',
          fears: '',
          wound: '',
          secret: '',
          created_at: when,
          updated_at: when,
        },
      ],
    });
    const repo = createExportRepository(db);
    const [sketch] = await repo.characters(ACCOUNT, {});
    expect(sketch).toMatchObject({
      id: ID,
      storyId: null,
      storyTitle: null,
      name: 'Mara',
      tagline: 'A line.',
    });
    expect(sent(query, 1)).toEqual([ACCOUNT, null, null]);
    await repo.characters(ACCOUNT, { storyId: STORY });
    expect(sent(query, 2)).toEqual([ACCOUNT, STORY, null]);
    await repo.characters(ACCOUNT, { id: ID });
    expect(sent(query, 3)).toEqual([ACCOUNT, null, ID]);
  });

  it('reads ties with both names, beats, notes with their bodies, and pictures without their bytes', async () => {
    const { db, query } = fakeDb(
      {
        rows: [
          {
            id: ID,
            story_id: STORY,
            character_a: WORLD,
            name_a: 'Mara',
            character_b: ACCOUNT,
            name_b: 'Tom',
            kind: 'rival',
            note: '',
            created_at: when,
            updated_at: when,
          },
        ],
      },
      {
        rows: [
          {
            id: ID,
            story_id: STORY,
            beat: 'catalyst',
            note: 'A letter.',
            scene_id: null,
            created_at: when,
            updated_at: when,
          },
        ],
      },
      {
        rows: [
          {
            id: ID,
            story_id: STORY,
            story_title: 'Mist',
            title: 'Why',
            body: 'Because.',
            source: '',
            tags: ['lane'],
            created_at: when,
            updated_at: when,
          },
        ],
      },
      {
        rows: [
          {
            id: ID,
            story_id: STORY,
            story_title: 'Mist',
            character_id: null,
            character_name: null,
            kind: 'cover',
            title: 'Cover',
            alt_text: '',
            mime_type: 'image/webp',
            width: 10,
            height: 20,
            byte_size: 300,
            page_position: null,
            created_at: when,
            updated_at: when,
          },
        ],
      },
    );
    const repo = createExportRepository(db);
    expect(await repo.relationships(ACCOUNT, STORY)).toEqual([
      {
        id: ID,
        storyId: STORY,
        characterA: { id: WORLD, name: 'Mara' },
        characterB: { id: ACCOUNT, name: 'Tom' },
        kind: 'rival',
        note: '',
        createdAt: iso,
        updatedAt: iso,
      },
    ]);
    expect(await repo.beats(ACCOUNT, null)).toEqual([
      {
        id: ID,
        storyId: STORY,
        beat: 'catalyst',
        note: 'A letter.',
        sceneId: null,
        createdAt: iso,
        updatedAt: iso,
      },
    ]);
    expect(await repo.notes(ACCOUNT, STORY)).toEqual([
      {
        id: ID,
        storyId: STORY,
        storyTitle: 'Mist',
        title: 'Why',
        body: 'Because.',
        source: '',
        tags: ['lane'],
        createdAt: iso,
        updatedAt: iso,
      },
    ]);
    const [picture] = await repo.pictures(ACCOUNT, null);
    expect(picture).toMatchObject({
      id: ID,
      storyId: STORY,
      kind: 'cover',
      mimeType: 'image/webp',
      byteSize: 300,
    });
    expect(query.mock.calls.map((call) => call[1])).toEqual([
      [ACCOUNT, STORY],
      [ACCOUNT, null],
      [ACCOUNT, STORY],
      [ACCOUNT, null],
    ]);
    for (const call of [1, 2, 3, 4]) expect(sql(query, call)).not.toMatch(/LIMIT/);
  });

  it('reads worlds and their entries with the write-ups', async () => {
    const { db, query } = fakeDb(
      {
        rows: [
          {
            id: WORLD,
            name: 'Caer',
            description: '',
            rules: 'No iron.',
            entry_count: 1,
            story_count: 1,
            created_at: when,
            updated_at: when,
          },
        ],
      },
      {
        rows: [
          {
            id: ID,
            world_id: WORLD,
            parent_id: null,
            art_asset_id: null,
            kind: 'location',
            name: 'The Lane',
            summary: '',
            body: 'Long and empty.',
            created_at: when,
            updated_at: when,
          },
        ],
      },
    );
    const repo = createExportRepository(db);
    expect(await repo.worlds(ACCOUNT, WORLD)).toEqual([
      {
        id: WORLD,
        name: 'Caer',
        description: '',
        rules: 'No iron.',
        entryCount: 1,
        storyCount: 1,
        createdAt: iso,
        updatedAt: iso,
      },
    ]);
    expect(await repo.entries(ACCOUNT, null)).toEqual([
      {
        id: ID,
        worldId: WORLD,
        parentId: null,
        artAssetId: null,
        kind: 'location',
        name: 'The Lane',
        summary: '',
        body: 'Long and empty.',
        createdAt: iso,
        updatedAt: iso,
      },
    ]);
    expect(sent(query, 1)).toEqual([ACCOUNT, WORLD]);
    expect(sent(query, 2)).toEqual([ACCOUNT, null]);
  });

  it('reads the goals as the targets, the zone and every day, or null for no such account', async () => {
    const { db, query } = fakeDb(
      { rows: [{ time_zone: 'Europe/London', daily_word_target: 500, weekly_word_target: null }] },
      {
        rows: [
          { day: '2026-10-30', words: 120 },
          { day: '2026-10-31', words: 40 },
        ],
      },
    );
    const repo = createExportRepository(db);
    expect(await repo.goals(ACCOUNT)).toEqual({
      timeZone: 'Europe/London',
      dailyTarget: 500,
      weeklyTarget: null,
      days: [
        { day: '2026-10-30', words: 120 },
        { day: '2026-10-31', words: 40 },
      ],
    });
    expect(sent(query, 1)).toEqual([ACCOUNT]);
    expect(sent(query, 2)).toEqual([ACCOUNT]);

    const nobody = fakeDb({ rows: [] });
    expect(await createExportRepository(nobody.db).goals(ACCOUNT)).toBeNull();
    expect(nobody.query).toHaveBeenCalledTimes(1);
  });

  it('uses the shared pool when no database is given, looked up at the first query', async () => {
    sharedPool.query.mockClear();
    const repo = createExportRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.beats(ACCOUNT, null)).toEqual([]);
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
  });
});
