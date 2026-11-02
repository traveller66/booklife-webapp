import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createExportRepository, type ExportRepository } from './export.repository';

/**
 * The export SQL against a real Postgres (the Docker database locally, a
 * service container in CI; skipped when TEST_DATABASE_URL is unset). Every
 * test runs inside a transaction that is rolled back, so the database is
 * left as it was found. One workshop is built in full for a writer made
 * on the spot (the local writer's own rows, whatever they hold, are not
 * read): two stories in two worlds (one put away), a sketch, and a
 * stranger's story that must never appear. Injection strings are stored
 * and read back unchanged: the proof that parameter binding holds.
 */
const url = process.env.TEST_DATABASE_URL;

const HOSTILE = [
  "'; DROP TABLE scenes; --",
  "Robert'); DELETE FROM notes WHERE ''='",
  '" OR 1=1 --',
  '$1 $2 $3',
  '\\x27 \\u0027',
  '<script>alert(1)</script>',
  'ünïcödé 🦋 and “quotes”',
];

describe.skipIf(!url)('the export repository against a real Postgres', () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  let db: PoolClient;
  let repo: ExportRepository;

  beforeAll(async () => {
    db = await pool.connect();
    repo = createExportRepository(db);
  });

  afterAll(async () => {
    db.release();
    await pool.end();
  });

  beforeEach(async () => {
    await db.query('BEGIN');
  });

  afterEach(async () => {
    await db.query('ROLLBACK');
  });

  async function one(sql: string, params: unknown[]): Promise<string> {
    const { rows } = await db.query<{ id: string }>(sql, params);
    return rows[0]!.id;
  }

  const account = (name: string) =>
    one('INSERT INTO accounts (display_name) VALUES ($1) RETURNING id', [name]);
  const world = (account: string, name: string, rules = '') =>
    one('INSERT INTO worlds (account_id, name, rules) VALUES ($1, $2, $3) RETURNING id', [
      account,
      name,
      rules,
    ]);
  const story = (account: string, title: string, worldId: string | null = null, archived = false) =>
    one(
      `INSERT INTO stories (account_id, title, world_id, archived_at)
       VALUES ($1, $2, $3, CASE WHEN $4::boolean THEN now() ELSE NULL END) RETURNING id`,
      [account, title, worldId, archived],
    );
  const chapter = (account: string, storyId: string, position: number, title = '') =>
    one('INSERT INTO chapters (account_id, story_id, position, title) VALUES ($1, $2, $3, $4) RETURNING id', [
      account,
      storyId,
      position,
      title,
    ]);
  const scene = (
    account: string,
    storyId: string,
    chapterId: string,
    position: number,
    body: string,
    title = '',
  ) =>
    one(
      'INSERT INTO scenes (account_id, story_id, chapter_id, position, body, title) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [account, storyId, chapterId, position, body, title],
    );
  const character = (account: string, storyId: string | null, name: string, backstory = '') =>
    one(
      'INSERT INTO characters (account_id, story_id, name, backstory) VALUES ($1, $2, $3, $4) RETURNING id',
      [account, storyId, name, backstory],
    );
  const tie = (account: string, storyId: string, a: string, b: string, note = '') => {
    const [low, high] = [a, b].sort();
    return one(
      'INSERT INTO character_relationships (account_id, story_id, character_a, character_b, kind, note) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [account, storyId, low, high, 'rival', note],
    );
  };
  const beat = (account: string, storyId: string, key: string, note: string, sceneId: string | null = null) =>
    one(
      'INSERT INTO story_beats (account_id, story_id, beat, note, scene_id) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [account, storyId, key, note, sceneId],
    );
  const note = (account: string, storyId: string | null, title: string, body: string, tags: string[] = []) =>
    one(
      'INSERT INTO notes (account_id, story_id, title, body, tags) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [account, storyId, title, body, tags],
    );
  const picture = (
    account: string,
    storyId: string | null,
    characterId: string | null,
    kind: string,
    title: string,
  ) =>
    one(
      `INSERT INTO art_assets (account_id, story_id, character_id, kind, title, mime_type, byte_size, width, height, storage_key, sha256)
       VALUES ($1, $2, $3, $4, $5, 'image/webp', 300, 10, 20, $6, repeat('a', 64)) RETURNING id`,
      [account, storyId, characterId, kind, title, `test/${title}/${Math.random()}`],
    );
  const entry = (account: string, worldId: string, name: string, parentId: string | null = null, body = '') =>
    one(
      "INSERT INTO world_entries (account_id, world_id, parent_id, kind, name, body) VALUES ($1, $2, $3, 'location', $4, $5) RETURNING id",
      [account, worldId, parentId, name, body],
    );

  /** A whole workshop for a writer made here, and a story for a stranger. */
  async function workshop() {
    const writer = await account('The writer');
    const other = await account('Someone else');
    const strangersStory = await story(other, 'Theirs');
    await chapter(other, strangersStory, 1, 'Not yours');
    await character(other, strangersStory, 'Nobody You Know');
    await note(other, null, 'Private', 'Theirs.');

    const caer = await world(writer, 'Caer Mist', HOSTILE[0]!);
    const empty = await world(writer, 'An Empty World');
    const mist = await story(writer, 'the lane in the mist', caer);
    const old = await story(writer, 'An Old Idea', null, true);
    const first = await chapter(writer, mist, 1, 'The Turning');
    const second = await chapter(writer, mist, 2);
    const opening = await scene(writer, mist, first, 1, HOSTILE.join('\n\n'), 'Hostile prose');
    const later = await scene(writer, mist, first, 2, 'She waited.');
    await scene(writer, mist, second, 1, 'Then nothing.');
    const mara = await character(writer, mist, 'Mara Vale', HOSTILE[1]!);
    const tom = await character(writer, mist, 'Tom Rook');
    const sketch = await character(writer, null, 'A Stranger at the Door');
    const rivalry = await tie(writer, mist, mara, tom, HOSTILE[2]!);
    await beat(writer, mist, 'catalyst', 'A letter arrives.', opening);
    await beat(writer, old, 'opening_image', 'Rain.');
    await note(writer, mist, 'Why the lane is empty', HOSTILE[3]!, ['lane', 'mist']);
    await note(writer, null, 'Untied', 'A thought.');
    const cover = await picture(writer, mist, null, 'cover', 'A cover');
    const portrait = await picture(writer, mist, mara, 'character', 'Mara');
    const loose = await picture(writer, null, null, 'other', 'Loose');
    const lane = await entry(writer, caer, 'The Lane', null, HOSTILE[4]!);
    const gate = await entry(writer, caer, 'The Gate', lane);
    await db.query('INSERT INTO writing_days (account_id, day, words_added) VALUES ($1, $2, $3)', [
      writer,
      '2020-01-02',
      120,
    ]);
    return {
      writer,
      other,
      strangersStory,
      caer,
      empty,
      mist,
      old,
      first,
      second,
      opening,
      later,
      mara,
      tom,
      sketch,
      rivalry,
      cover,
      portrait,
      loose,
      lane,
      gate,
    };
  }

  it('reads every story by title with the put-away ones last, or one, never a stranger’s', async () => {
    const w = await workshop();
    const all = await repo.stories(w.writer, null);
    expect(all.map((s) => [s.id, s.archivedAt === null])).toEqual([
      [w.mist, true],
      [w.old, false],
    ]);
    expect(all[0]).toMatchObject({ worldId: w.caer, chapterCount: 2, wordCount: expect.any(Number) });
    expect(all[0]!.wordCount).toBeGreaterThan(10);
    expect(await repo.stories(w.writer, w.old)).toHaveLength(1);
    expect(await repo.stories(w.writer, w.strangersStory)).toEqual([]);
    expect((await repo.stories(w.other, null)).map((s) => s.id)).toEqual([w.strangersStory]);
  });

  it('reads chapters and scenes in reading order, the prose exactly as stored', async () => {
    const w = await workshop();
    expect((await repo.chapters(w.writer, w.mist)).map((c) => [c.position, c.title])).toEqual([
      [1, 'The Turning'],
      [2, ''],
    ]);
    expect(await repo.chapters(w.writer, w.strangersStory)).toEqual([]);
    const scenes = await repo.scenes(w.writer, w.mist);
    expect(scenes.map((s) => [s.chapterId, s.position])).toEqual([
      [w.first, 1],
      [w.first, 2],
      [w.second, 1],
    ]);
    expect(scenes[0]).toMatchObject({ title: 'Hostile prose', body: HOSTILE.join('\n\n') });
    expect(scenes[0]!.wordCount).toBeGreaterThan(0);
    expect((await repo.scenes(w.writer, null)).length).toBe(3);
    expect(await repo.scenes(w.other, null)).toEqual([]);
  });

  it('reads one story’s cast, one person, or everyone with the sketches, by name', async () => {
    const w = await workshop();
    expect((await repo.characters(w.writer, { storyId: w.mist })).map((c) => c.name)).toEqual([
      'Mara Vale',
      'Tom Rook',
    ]);
    const [mara] = await repo.characters(w.writer, { id: w.mara });
    expect(mara).toMatchObject({
      name: 'Mara Vale',
      storyTitle: 'the lane in the mist',
      backstory: HOSTILE[1],
    });
    expect((await repo.characters(w.writer, {})).map((c) => [c.name, c.storyId])).toEqual([
      ['A Stranger at the Door', null],
      ['Mara Vale', w.mist],
      ['Tom Rook', w.mist],
    ]);
    expect(await repo.characters(w.writer, { id: w.strangersStory })).toEqual([]);
    expect((await repo.characters(w.other, {})).map((c) => c.name)).toEqual(['Nobody You Know']);
  });

  it('reads the ties with the name on each end, and the beats with their scenes', async () => {
    const w = await workshop();
    const [rivalry] = await repo.relationships(w.writer, w.mist);
    expect(rivalry).toMatchObject({ id: w.rivalry, kind: 'rival', note: HOSTILE[2] });
    expect([rivalry!.characterA.name, rivalry!.characterB.name].sort()).toEqual(['Mara Vale', 'Tom Rook']);
    expect(await repo.relationships(w.writer, null)).toHaveLength(1);
    expect(await repo.relationships(w.writer, w.old)).toEqual([]);
    expect((await repo.beats(w.writer, null)).map((b) => [b.storyId, b.beat, b.sceneId])).toEqual(
      expect.arrayContaining([
        [w.mist, 'catalyst', w.opening],
        [w.old, 'opening_image', null],
      ]),
    );
    expect((await repo.beats(w.writer, w.old)).map((b) => b.note)).toEqual(['Rain.']);
  });

  it('reads notes with their whole bodies and tags, tied to a story or not', async () => {
    const w = await workshop();
    const tied = await repo.notes(w.writer, w.mist);
    expect(tied).toHaveLength(1);
    expect(tied[0]).toMatchObject({
      title: 'Why the lane is empty',
      body: HOSTILE[3],
      tags: ['lane', 'mist'],
      storyTitle: 'the lane in the mist',
    });
    const all = await repo.notes(w.writer, null);
    expect(all.map((n) => n.title).sort()).toEqual(['Untied', 'Why the lane is empty']);
    expect(all.find((n) => n.title === 'Untied')).toMatchObject({ storyId: null, storyTitle: null });
    expect((await repo.notes(w.other, null)).map((n) => n.title)).toEqual(['Private']);
  });

  it('reads pictures without their bytes, with the story and the person they belong to', async () => {
    const w = await workshop();
    const ofStory = await repo.pictures(w.writer, w.mist);
    expect(ofStory.map((p) => p.id).sort()).toEqual([w.cover, w.portrait].sort());
    expect(ofStory.find((p) => p.id === w.portrait)).toMatchObject({
      characterId: w.mara,
      characterName: 'Mara Vale',
      storyTitle: 'the lane in the mist',
      mimeType: 'image/webp',
      byteSize: 300,
      width: 10,
      height: 20,
    });
    const all = await repo.pictures(w.writer, null);
    expect(all.map((p) => p.id).sort()).toEqual([w.cover, w.loose, w.portrait].sort());
    expect(all.find((p) => p.id === w.loose)).toMatchObject({ storyId: null, characterId: null });
    expect(Object.keys(all[0]!)).not.toContain('bytes');
  });

  it('reads every world by name, or one, and the entries with their write-ups and parents', async () => {
    const w = await workshop();
    expect((await repo.worlds(w.writer, null)).map((x) => x.name)).toEqual(['An Empty World', 'Caer Mist']);
    const [caer] = await repo.worlds(w.writer, w.caer);
    expect(caer).toMatchObject({ rules: HOSTILE[0], entryCount: 2, storyCount: 1 });
    const entries = await repo.entries(w.writer, w.caer);
    expect(entries.map((e) => [e.name, e.parentId])).toEqual([
      ['The Gate', w.lane],
      ['The Lane', null],
    ]);
    expect(entries[1]!.body).toBe(HOSTILE[4]);
    expect(await repo.entries(w.writer, w.empty)).toEqual([]);
    expect(await repo.entries(w.other, null)).toEqual([]);
  });

  it('reads the goals: the targets, the zone, and every day with words, oldest first', async () => {
    const w = await workshop();
    await db.query('UPDATE accounts SET daily_word_target = 500 WHERE id = $1', [w.writer]);
    const goals = await repo.goals(w.writer);
    expect(goals).toMatchObject({ dailyTarget: 500, weeklyTarget: null, timeZone: 'UTC' });
    expect(goals!.days[0]).toEqual({ day: '2020-01-02', words: 120 });
    // The scenes written above add today through V7's trigger; either way the oldest day comes first.
    expect(goals!.days.map((d) => d.day)).toEqual([...goals!.days.map((d) => d.day)].sort());
    expect(await repo.goals('11111111-1111-4111-8111-111111111111')).toBeNull();
  });
});
