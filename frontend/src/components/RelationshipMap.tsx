import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { relationshipKinds, relationships as copy } from '../content/site';
import { isUnreachable } from '../lib/api';
import { describeError } from '../lib/describe-error';
import { layoutMap, type MapCharacter } from '../lib/relationship-map';
import { listRelationships, type Relationship } from '../lib/relationships';
import styles from './RelationshipMap.module.css';

type Ties =
  | { state: 'loading' }
  | { state: 'ready'; relationships: Relationship[] }
  | { state: 'failed'; message: string; retry: boolean };

/**
 * The relationship map on a story page: the cast round a circle, a line for
 * every tie with its kind at the midpoint, drawn as plain SVG. The drawing is
 * decoration for sighted readers; the list under it carries the same facts
 * for everyone else, and is where each tie links to a profile. The cast comes
 * from the section that already loaded it; the ties are fetched here.
 */
export function RelationshipMap({ storyId, characters }: { storyId: string; characters: MapCharacter[] }) {
  const [ties, setTies] = useState<Ties>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setTies({ state: 'loading' });
    listRelationships(storyId)
      .then((relationships) => {
        if (!cancelled) setTies({ state: 'ready', relationships });
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setTies({ state: 'failed', message: describeError(error), retry: isUnreachable(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [storyId, attempt]);

  return (
    <section className={styles.map} aria-labelledby="map-heading">
      <header className={`mist ${styles.head}`}>
        <h3 id="map-heading">{copy.map.heading}</h3>
        <p className={styles.intro}>{copy.map.intro}</p>
      </header>

      {ties.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.map.loading}
        </p>
      ) : null}
      {ties.state === 'failed' ? (
        <div className={`alert ${styles.failed}`} role="alert">
          <p>{ties.message}</p>
          {ties.retry ? (
            <button type="button" className="btn btn-secondary" onClick={retry}>
              Try again
            </button>
          ) : null}
        </div>
      ) : null}
      {ties.state === 'ready' ? (
        <Drawing storyId={storyId} characters={characters} relationships={ties.relationships} />
      ) : null}
    </section>
  );
}

function Drawing({
  storyId,
  characters,
  relationships,
}: {
  storyId: string;
  characters: MapCharacter[];
  relationships: Relationship[];
}) {
  if (characters.length < 2) return <p className={`mist ${styles.quiet}`}>{copy.map.needTwo}</p>;
  if (relationships.length === 0) return <p className={`mist ${styles.quiet}`}>{copy.map.empty}</p>;
  const layout = layoutMap(characters, relationships);
  return (
    <>
      <svg
        className={styles.drawing}
        viewBox={`0 0 ${layout.size} ${layout.size}`}
        aria-hidden="true"
        focusable="false"
      >
        {layout.edges.map((edge) => (
          <g key={edge.id} className={styles.edge}>
            <line x1={edge.from.x} y1={edge.from.y} x2={edge.to.x} y2={edge.to.y} />
            <text x={edge.x} y={edge.y} textAnchor="middle" dominantBaseline="middle">
              {relationshipKinds[edge.kind]}
            </text>
          </g>
        ))}
        {layout.nodes.map((node) => (
          <g key={node.id} className={styles.node}>
            <circle cx={node.x} cy={node.y} r={9} />
            <text x={node.labelX} y={node.labelY} textAnchor={node.anchor} dominantBaseline="middle">
              {node.name}
            </text>
          </g>
        ))}
      </svg>
      <ul className={styles.list} aria-label={copy.map.listLabel}>
        {relationships.map((relationship) => (
          <li key={relationship.id}>
            <Link to={`/stories/${storyId}/characters/${relationship.characterA.id}`}>
              {relationship.characterA.name}
            </Link>
            <span className="pill pill--blue">{relationshipKinds[relationship.kind]}</span>
            <Link to={`/stories/${storyId}/characters/${relationship.characterB.id}`}>
              {relationship.characterB.name}
            </Link>
            {relationship.note ? <span className={styles.note}>{relationship.note}</span> : null}
          </li>
        ))}
      </ul>
    </>
  );
}
