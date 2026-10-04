import { describe, expect, it, vi } from 'vitest';
import { RelationshipError } from './relationships.errors';
import { createRelationshipsRepository, toRelationship, type Queryable } from './relationships.repository';

/**
 * The repository's own logic, with a fake database: row mapping, the
 * translation of Postgres's refusals, and the default pool. The SQL itself
 * is proven in relationships.repository.integration.test.ts.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const A = '1a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const B = '2b4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

const sharedPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
vi.mock('@/server/db/pool', () => ({ getPool: () => sharedPool }));

const input = { characterA: A, characterB: B, kind: 'rival' as const, note: '' };

function failingDb(error: unknown) {
  return { query: vi.fn().mockRejectedValue(error) } as unknown as Queryable;
}

describe('toRelationship', () => {
  it('turns a joined row into the pair with names, camelCase, ISO dates, no account id', () => {
    const when = new Date('2026-10-04T18:00:00Z');
    expect(
      toRelationship({
        id: ID,
        story_id: STORY,
        character_a: A,
        name_a: 'Ash',
        character_b: B,
        name_b: 'Wren',
        kind: 'rival',
        note: 'Since the orchard.',
        created_at: when,
        updated_at: when,
      }),
    ).toEqual({
      id: ID,
      storyId: STORY,
      characterA: { id: A, name: 'Ash' },
      characterB: { id: B, name: 'Wren' },
      kind: 'rival',
      note: 'Since the orchard.',
      createdAt: '2026-10-04T18:00:00.000Z',
      updatedAt: '2026-10-04T18:00:00.000Z',
    });
  });
});

describe('the repository with a fake database', () => {
  it('turns a unique-key refusal into already_linked', async () => {
    const repo = createRelationshipsRepository(
      failingDb(
        Object.assign(new Error('duplicate key'), {
          code: '23505',
          constraint: 'character_relationships_character_a_character_b_key',
        }),
      ),
    );
    await expect(repo.create(ACCOUNT, STORY, input)).rejects.toMatchObject({
      code: 'already_linked',
      issues: [{ path: 'characterB' }],
    });
  });

  it('turns a foreign-key refusal on a character into character_not_found, naming the side', async () => {
    const forA = createRelationshipsRepository(
      failingDb(
        Object.assign(new Error('fk'), {
          code: '23503',
          constraint: 'character_relationships_character_a_story_id_account_id_fkey',
        }),
      ),
    );
    await expect(forA.create(ACCOUNT, STORY, input)).rejects.toMatchObject({
      code: 'character_not_found',
      issues: [{ path: 'characterA' }],
    });
    const forB = createRelationshipsRepository(
      failingDb(
        Object.assign(new Error('fk'), {
          code: '23503',
          constraint: 'character_relationships_character_b_story_id_account_id_fkey',
        }),
      ),
    );
    await expect(forB.create(ACCOUNT, STORY, input)).rejects.toMatchObject({
      code: 'character_not_found',
      issues: [{ path: 'characterB' }],
    });
  });

  it('turns a foreign-key refusal on the story into not_found', async () => {
    const repo = createRelationshipsRepository(
      failingDb(
        Object.assign(new Error('fk'), {
          code: '23503',
          constraint: 'character_relationships_story_id_account_id_fkey',
        }),
      ),
    );
    await expect(repo.create(ACCOUNT, STORY, input)).rejects.toMatchObject({
      code: 'not_found',
      message: 'No such story.',
    });
    const noConstraint = createRelationshipsRepository(
      failingDb(Object.assign(new Error('fk'), { code: '23503' })),
    );
    await expect(noConstraint.create(ACCOUNT, STORY, input)).rejects.toBeInstanceOf(RelationshipError);
  });

  it('lets every other database error through untouched', async () => {
    const broken = Object.assign(new Error('deadlock detected'), { code: '40P01' });
    await expect(createRelationshipsRepository(failingDb(broken)).create(ACCOUNT, STORY, input)).rejects.toBe(
      broken,
    );
    await expect(
      createRelationshipsRepository(failingDb('not even an Error')).create(ACCOUNT, STORY, input),
    ).rejects.toBe('not even an Error');
  });

  it('reports a delete that found nothing, even when pg gives no row count', async () => {
    const db = { query: vi.fn().mockResolvedValue({ rowCount: null, rows: [] }) } as unknown as Queryable;
    expect(await createRelationshipsRepository(db).remove(ACCOUNT, ID)).toBe(false);
  });

  it('returns null from get and update, an empty list, and no story, when there are no rows', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const repo = createRelationshipsRepository({ query } as unknown as Queryable);
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(await repo.update(ACCOUNT, ID, { kind: 'ally' })).toBeNull();
    expect(await repo.list(ACCOUNT, STORY)).toEqual([]);
    expect(await repo.storyExists(ACCOUNT, STORY)).toBe(false);
    // The update sends an unset field as null so COALESCE keeps the stored value.
    expect(query.mock.calls[1]![1]).toEqual([ID, ACCOUNT, 'ally', null]);
  });

  it('reads the row back after an update, and reports null if it vanished in between', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ id: ID }] })
      .mockResolvedValueOnce({ rows: [] });
    const repo = createRelationshipsRepository({ query } as unknown as Queryable);
    expect(await repo.update(ACCOUNT, ID, { note: 'n' })).toBeNull();
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('uses the shared pool when not given a database, and only at the first query', async () => {
    const repo = createRelationshipsRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
    expect(sharedPool.query.mock.calls[0]![1]).toEqual([ID, ACCOUNT]);
  });
});
