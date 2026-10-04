import { afterEach, describe, expect, it } from 'vitest';
import { relationshipKinds } from '../content/site';
import { fakeApi, makeCharacter, makeRelationship, makeStory, type FakeApi } from '../test/fake-api';
import { ApiError } from './api';
import {
  createRelationship,
  deleteRelationship,
  involves,
  isRelationshipKind,
  listRelationships,
  otherSide,
  RELATIONSHIP_KINDS,
  tiesOf,
  updateRelationship,
} from './relationships';

describe('the relationships API functions', () => {
  let api: FakeApi;
  const story = makeStory({ title: 'Mist' });
  const wren = makeCharacter(story.id, { name: 'Wren' });
  const ash = makeCharacter(story.id, { name: 'Ash' });
  const moss = makeCharacter(story.id, { name: 'Moss' });

  afterEach(() => {
    api?.restore();
  });

  it('lists a story’s relationships, with both names', async () => {
    const tie = makeRelationship(wren, ash, { kind: 'rival' });
    api = fakeApi([story], [wren, ash, moss], [tie]);
    const listed = await listRelationships(story.id);
    expect(listed).toHaveLength(1);
    expect([listed[0]!.characterA.name, listed[0]!.characterB.name].sort()).toEqual(['Ash', 'Wren']);
    expect(api.calls).toEqual([{ method: 'GET', url: `/api/stories/${story.id}/relationships` }]);
  });

  it('ties two characters, in whichever order, and reads the pair back in canonical order', async () => {
    api = fakeApi([story], [wren, ash]);
    const made = await createRelationship(story.id, {
      characterA: wren.id,
      characterB: ash.id,
      kind: 'ally',
    });
    expect(made.characterA.id < made.characterB.id).toBe(true);
    expect(made.kind).toBe('ally');
    expect(api.calls[0]).toEqual({
      method: 'POST',
      url: `/api/stories/${story.id}/relationships`,
      body: { characterA: wren.id, characterB: ash.id, kind: 'ally' },
    });
  });

  it('updates and deletes one tie', async () => {
    const tie = makeRelationship(wren, ash);
    api = fakeApi([story], [wren, ash], [tie]);
    expect(await updateRelationship(tie.id, { kind: 'enemy', note: 'Since the orchard.' })).toMatchObject({
      kind: 'enemy',
      note: 'Since the orchard.',
    });
    expect(api.calls[0]).toEqual({
      method: 'PATCH',
      url: `/api/relationships/${tie.id}`,
      body: { kind: 'enemy', note: 'Since the orchard.' },
    });
    await expect(deleteRelationship(tie.id)).resolves.toBeUndefined();
    expect(api.relationships).toEqual([]);
  });

  it('escapes the ids in the address', async () => {
    api = fakeApi([story]);
    await expect(listRelationships('a/b')).rejects.toBeInstanceOf(ApiError);
    expect(api.calls[0]?.url).toBe('/api/stories/a%2Fb/relationships');
    await expect(deleteRelationship('../x')).rejects.toBeInstanceOf(ApiError);
    expect(api.calls[1]?.url).toBe('/api/relationships/..%2Fx');
  });

  it('passes the server’s refusals through as ApiErrors with their issues', async () => {
    api = fakeApi([story], [wren, ash], [makeRelationship(wren, ash)]);
    const again = await createRelationship(story.id, { characterA: ash.id, characterB: wren.id }).catch(
      (e: unknown) => e,
    );
    expect(again).toBeInstanceOf(ApiError);
    expect((again as ApiError).issues[0]?.message).toBe('Those two are already linked.');
    const self = await createRelationship(story.id, { characterA: wren.id, characterB: wren.id }).catch(
      (e: unknown) => e,
    );
    expect((self as ApiError).issues[0]?.message).toBe('A character cannot be related to themselves.');
  });
});

describe('kinds', () => {
  it('come from the site’s words, keys matching the API', () => {
    expect(RELATIONSHIP_KINDS).toEqual(Object.keys(relationshipKinds));
    expect(RELATIONSHIP_KINDS).toEqual([
      'family',
      'friend',
      'ally',
      'rival',
      'enemy',
      'lover',
      'mentor',
      'colleague',
      'other',
    ]);
    for (const kind of RELATIONSHIP_KINDS) expect(isRelationshipKind(kind)).toBe(true);
    expect(isRelationshipKind('nemesis')).toBe(false);
    expect(isRelationshipKind('Friend')).toBe(false);
  });
});

describe('reading a tie from one side', () => {
  const story = makeStory();
  const wren = makeCharacter(story.id, { name: 'Wren' });
  const ash = makeCharacter(story.id, { name: 'Ash' });
  const moss = makeCharacter(story.id, { name: 'Moss' });
  const wrenAsh = makeRelationship(wren, ash);
  const wrenMoss = makeRelationship(wren, moss);
  const ashMoss = makeRelationship(ash, moss);

  it('knows who is involved and who the other side is', () => {
    expect(involves(wrenAsh, wren.id)).toBe(true);
    expect(involves(wrenAsh, ash.id)).toBe(true);
    expect(involves(wrenAsh, moss.id)).toBe(false);
    expect(otherSide(wrenAsh, wren.id)).toEqual({ id: ash.id, name: 'Ash' });
    expect(otherSide(wrenAsh, ash.id)).toEqual({ id: wren.id, name: 'Wren' });
  });

  it('lists one character’s ties by the other name', () => {
    expect(tiesOf([wrenMoss, ashMoss, wrenAsh], wren.id).map((t) => otherSide(t, wren.id).name)).toEqual([
      'Ash',
      'Moss',
    ]);
    expect(tiesOf([wrenMoss, ashMoss, wrenAsh], moss.id).map((t) => otherSide(t, moss.id).name)).toEqual([
      'Ash',
      'Wren',
    ]);
    expect(tiesOf([wrenAsh], moss.id)).toEqual([]);
  });
});
