import type { Relationship, RelationshipKind } from './relationships';

/**
 * The geometry of the relationship map, with no React and no SVG in it: the
 * cast sits round a circle, in the order given, and every relationship is a
 * line between two of them with its kind at the midpoint. Pure, so it is
 * tested in plain Node; the component only draws what comes out.
 */

export interface MapCharacter {
  id: string;
  name: string;
}

export interface MapNode extends MapCharacter {
  x: number;
  y: number;
  /** Where the name goes: just outside the circle, on the node's side. */
  labelX: number;
  labelY: number;
  anchor: 'start' | 'middle' | 'end';
}

export interface MapEdge {
  id: string;
  from: MapNode;
  to: MapNode;
  kind: RelationshipKind;
  /** The midpoint, where the kind is written. */
  x: number;
  y: number;
}

export interface MapLayout {
  size: number;
  nodes: MapNode[];
  edges: MapEdge[];
}

export const MAP_SIZE = 600;
const RING = 0.37; // the circle's radius as a share of the size
const LABEL_GAP = 26; // from a node's centre to the start of its name

/**
 * Places the characters evenly round a circle, the first at the top and the
 * rest clockwise, and lays a line for every relationship whose two ends are
 * both on the map. A relationship naming a character who is not in the cast
 * (which the database does not allow, but the two lists are fetched
 * separately) is left out rather than drawn to nowhere.
 */
export function layoutMap(
  characters: MapCharacter[],
  relationships: Relationship[],
  size = MAP_SIZE,
): MapLayout {
  const centre = size / 2;
  const radius = size * RING;
  const nodes: MapNode[] = characters.map((character, index) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / characters.length;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return {
      ...character,
      x: round(centre + radius * cos),
      y: round(centre + radius * sin),
      labelX: round(centre + (radius + LABEL_GAP) * cos),
      labelY: round(centre + (radius + LABEL_GAP) * sin),
      anchor: Math.abs(cos) < 0.3 ? 'middle' : cos > 0 ? 'start' : 'end',
    };
  });
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const edges: MapEdge[] = [];
  for (const relationship of relationships) {
    const from = byId.get(relationship.characterA.id);
    const to = byId.get(relationship.characterB.id);
    if (!from || !to) continue;
    edges.push({
      id: relationship.id,
      from,
      to,
      kind: relationship.kind,
      x: round((from.x + to.x) / 2),
      y: round((from.y + to.y) / 2),
    });
  }
  return { size, nodes, edges };
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
