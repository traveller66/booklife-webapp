import { describe, expect, it } from 'vitest';
import type { EntrySummary } from './world-entries';
import { buildTree, descendantsOf, flatten, pathTo, possibleParents, type TreeNode } from './world-tree';

let n = 0;
function entry(name: string, parentId: string | null = null, id = `id-${name}`): EntrySummary {
  n += 1;
  return {
    id,
    worldId: 'w',
    parentId,
    artAssetId: null,
    kind: 'location',
    name,
    summary: '',
    createdAt: `2026-10-05T00:00:${String(n % 60).padStart(2, '0')}.000Z`,
    updatedAt: '2026-10-05T00:00:00.000Z',
  };
}

/** The tree as nested names, easy to read in a failure. */
function shape(tree: TreeNode[]): unknown[] {
  return tree.map((node) =>
    node.children.length ? { [node.entry.name]: shape(node.children) } : node.entry.name,
  );
}

// The Archipelago > Gont > Re Albi, The Archipelago > Roke; The Kargs at the top.
const archipelago = entry('The Archipelago');
const gont = entry('Gont', archipelago.id);
const re = entry('Re Albi', gont.id);
const roke = entry('roke', archipelago.id);
const kargs = entry('The Kargs');
const world = [re, kargs, roke, gont, archipelago];

describe('buildTree', () => {
  it('nests every entry under its parent, siblings by name whatever the case', () => {
    expect(shape(buildTree(world))).toEqual([
      { 'The Archipelago': [{ Gont: ['Re Albi'] }, 'roke'] },
      'The Kargs',
    ]);
  });

  it('gives an empty world an empty tree', () => {
    expect(buildTree([])).toEqual([]);
  });

  it('keeps the order steady for twins: same name, ordered by id', () => {
    const twins = [entry('Twin', null, 'b'), entry('Twin', null, 'a')];
    expect(buildTree(twins).map((node) => node.entry.id)).toEqual(['a', 'b']);
  });

  it('shows an entry whose parent is missing at the top, rather than losing it', () => {
    const stray = entry('Stray', 'gone');
    expect(shape(buildTree([stray, kargs]))).toEqual(['Stray', 'The Kargs']);
  });

  it('never hangs on a loop the database would refuse, and loses nothing', () => {
    const a = entry('A', 'id-B');
    const b = entry('B', 'id-A');
    const tree = buildTree([a, b, kargs]);
    expect(shape(tree)).toEqual(['The Kargs', { A: ['B'] }]);
    expect(flatten(tree)).toHaveLength(3);
  });
});

describe('flatten', () => {
  it('lists the tree depth first with each line’s depth', () => {
    expect(flatten(buildTree(world)).map(({ entry: e, depth }) => `${depth}:${e.name}`)).toEqual([
      '0:The Archipelago',
      '1:Gont',
      '2:Re Albi',
      '1:roke',
      '0:The Kargs',
    ]);
  });
});

describe('descendantsOf', () => {
  it('finds everything inside an entry, however deep, and not the entry itself', () => {
    expect(descendantsOf(world, archipelago.id)).toEqual(new Set([gont.id, re.id, roke.id]));
    expect(descendantsOf(world, gont.id)).toEqual(new Set([re.id]));
    expect(descendantsOf(world, re.id)).toEqual(new Set());
  });

  it('stops on a loop', () => {
    const a = entry('A', 'id-B');
    const b = entry('B', 'id-A');
    expect(descendantsOf([a, b], a.id)).toEqual(new Set([b.id]));
  });
});

describe('possibleParents', () => {
  it('offers everything but the entry and what is inside it, in tree order', () => {
    expect(possibleParents(world, gont.id).map((line) => line.entry.name)).toEqual([
      'The Archipelago',
      'roke',
      'The Kargs',
    ]);
    expect(possibleParents(world, archipelago.id).map((line) => line.entry.name)).toEqual(['The Kargs']);
    expect(possibleParents(world, re.id)).toHaveLength(4);
  });

  it('keeps each line’s depth for the indent', () => {
    expect(possibleParents(world, kargs.id).map((line) => line.depth)).toEqual([0, 1, 2, 1]);
  });
});

describe('pathTo', () => {
  it('lists the entries an entry sits inside, outermost first', () => {
    expect(pathTo(world, re.id).map((e) => e.name)).toEqual(['The Archipelago', 'Gont']);
    expect(pathTo(world, gont.id).map((e) => e.name)).toEqual(['The Archipelago']);
    expect(pathTo(world, kargs.id)).toEqual([]);
    expect(pathTo(world, 'nobody')).toEqual([]);
  });

  it('stops at a missing parent, and on a loop', () => {
    expect(pathTo([entry('Stray', 'gone')], 'id-Stray')).toEqual([]);
    const a = entry('A', 'id-B');
    const b = entry('B', 'id-A');
    expect(pathTo([a, b], a.id).map((e) => e.name)).toEqual(['B']);
  });
});
