import { describe, expect, it } from 'vitest';
import { layoutMap, MAP_SIZE } from './relationship-map';
import type { Relationship } from './relationships';

const cast = [
  { id: 'a', name: 'Ash' },
  { id: 'b', name: 'Bramble' },
  { id: 'c', name: 'Cinder' },
  { id: 'd', name: 'Dew' },
];

const tie = (x: string, y: string, kind: Relationship['kind'] = 'friend'): Relationship => ({
  id: `${x}-${y}`,
  storyId: 's',
  characterA: { id: x, name: x },
  characterB: { id: y, name: y },
  kind,
  note: '',
  createdAt: '2026-10-04T18:00:00.000Z',
  updatedAt: '2026-10-04T18:00:00.000Z',
});

describe('layoutMap', () => {
  it('places the cast evenly round a circle, the first at the top, clockwise', () => {
    const { size, nodes } = layoutMap(cast, []);
    expect(size).toBe(MAP_SIZE);
    expect(nodes.map((n) => n.id)).toEqual(['a', 'b', 'c', 'd']);
    const centre = MAP_SIZE / 2;
    const [top, right, bottom, left] = nodes;
    expect(top).toMatchObject({ x: centre, anchor: 'middle' });
    expect(top!.y).toBeLessThan(centre);
    expect(right!.x).toBeGreaterThan(centre);
    expect(right).toMatchObject({ y: centre, anchor: 'start' });
    expect(bottom).toMatchObject({ x: centre, anchor: 'middle' });
    expect(bottom!.y).toBeGreaterThan(centre);
    expect(left!.x).toBeLessThan(centre);
    expect(left).toMatchObject({ y: centre, anchor: 'end' });
    // Every node is the same distance from the centre.
    const distances = nodes.map((n) => Math.hypot(n.x - centre, n.y - centre));
    for (const d of distances) expect(d).toBeCloseTo(distances[0]!, 0);
  });

  it('puts each name just outside the circle, on the node’s own side', () => {
    const centre = MAP_SIZE / 2;
    for (const node of layoutMap(cast, []).nodes) {
      const nodeDistance = Math.hypot(node.x - centre, node.y - centre);
      const labelDistance = Math.hypot(node.labelX - centre, node.labelY - centre);
      expect(labelDistance).toBeGreaterThan(nodeDistance);
      expect(Math.sign(node.labelX - centre) || 0).toBe(Math.sign(node.x - centre) || 0);
    }
  });

  it('keeps every point inside the drawing, whatever the size and cast', () => {
    for (const size of [300, MAP_SIZE, 1000]) {
      for (const count of [1, 2, 3, 7, 12]) {
        const many = Array.from({ length: count }, (_, i) => ({ id: String(i), name: `N${i}` }));
        for (const node of layoutMap(many, [], size).nodes) {
          for (const value of [node.x, node.y, node.labelX, node.labelY]) {
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(size);
          }
        }
      }
    }
  });

  it('draws one edge per relationship, between the right nodes, labelled at the midpoint', () => {
    const { nodes, edges } = layoutMap(cast, [tie('a', 'c', 'rival'), tie('b', 'd')]);
    expect(edges).toHaveLength(2);
    const [ac, bd] = edges;
    expect(ac).toMatchObject({ id: 'a-c', kind: 'rival' });
    expect(ac!.from).toBe(nodes[0]);
    expect(ac!.to).toBe(nodes[2]);
    expect(ac!.x).toBeCloseTo((nodes[0]!.x + nodes[2]!.x) / 2, 0);
    expect(ac!.y).toBeCloseTo((nodes[0]!.y + nodes[2]!.y) / 2, 0);
    expect(bd!.from).toBe(nodes[1]);
    expect(bd!.to).toBe(nodes[3]);
  });

  it('leaves out a relationship whose character is not on the map, rather than drawing to nowhere', () => {
    const { edges } = layoutMap(cast, [tie('a', 'zzz'), tie('nope', 'b'), tie('c', 'd')]);
    expect(edges.map((e) => e.id)).toEqual(['c-d']);
  });

  it('copes with an empty cast and a single character', () => {
    expect(layoutMap([], [])).toEqual({ size: MAP_SIZE, nodes: [], edges: [] });
    const one = layoutMap([cast[0]!], [tie('a', 'a')]);
    expect(one.nodes).toHaveLength(1);
    expect(one.edges).toHaveLength(1); // the geometry does not judge; the database forbids this row
  });

  it('rounds to a tenth so the SVG stays small and stable', () => {
    for (const node of layoutMap(cast, []).nodes) {
      for (const value of [node.x, node.y, node.labelX, node.labelY]) {
        expect(Math.round(value * 10) / 10).toBe(value);
      }
    }
  });
});
