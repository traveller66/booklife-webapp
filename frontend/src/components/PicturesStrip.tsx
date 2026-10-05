import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { art as copy } from '../content/site';
import { listPictures, stripOrder, type Picture, type PictureFilter } from '../lib/art';
import { describeError } from '../lib/describe-error';
import { Icon } from './Icon';
import { PictureCard } from './PictureCard';
import sectionStyles from './StoryWorldSection.module.css';
import styles from './PicturesStrip.module.css';

/** How many pictures a strip shows; the rest are a click away in Art Grab. */
export const STRIP_SIZE = 8;

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; pictures: Picture[]; more: boolean }
  | { state: 'failed'; message: string };

/**
 * A few of the pictures that belong to something (a story, a character),
 * covers first, with the way to add one there and to see them all in Art
 * Grab, which opens already filtered. A helper on a page that has its own
 * work to do: when it cannot load, it says so and the page carries on.
 */
export function PicturesStrip({
  id,
  heading,
  intro,
  empty,
  filter,
  query,
}: {
  /** Names the section's heading, unique on the page. */
  id: string;
  heading: string;
  intro: string;
  empty: string;
  filter: PictureFilter;
  /** The Art Grab address's query that shows the same pictures and fills in the upload form. */
  query: string;
}) {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const { storyId, characterId, kind } = filter;

  useEffect(() => {
    let cancelled = false;
    listPictures({ storyId, characterId, kind })
      .then(({ pictures }) => {
        if (cancelled) return;
        const ordered = stripOrder(pictures);
        setLoaded({
          state: 'ready',
          pictures: ordered.slice(0, STRIP_SIZE),
          more: ordered.length > STRIP_SIZE,
        });
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoaded({ state: 'failed', message: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [storyId, characterId, kind]);

  return (
    <section className={sectionStyles.section} aria-labelledby={`${id}-heading`}>
      <header className={`mist ${sectionStyles.head}`}>
        <h2 id={`${id}-heading`}>{heading}</h2>
        <p className={sectionStyles.intro}>{intro}</p>
      </header>
      <div className={`card ${styles.card}`}>
        {loaded.state === 'loading' ? (
          <p className={sectionStyles.quiet} role="status">
            {copy.strip.loading}
          </p>
        ) : null}
        {loaded.state === 'failed' ? (
          <p className="alert" role="alert">
            {loaded.message}
          </p>
        ) : null}
        {loaded.state === 'ready' && loaded.pictures.length === 0 ? (
          <p className={sectionStyles.quiet}>{empty}</p>
        ) : null}
        {loaded.state === 'ready' && loaded.pictures.length > 0 ? (
          <ul className={styles.grid}>
            {loaded.pictures.map((picture) => (
              <PictureCard
                key={picture.id}
                picture={picture}
                showStory={!storyId && !characterId}
                showCharacter={!characterId}
              />
            ))}
          </ul>
        ) : null}
        {loaded.state === 'ready' && loaded.more ? (
          <p className={sectionStyles.quiet}>{copy.strip.more}</p>
        ) : null}
        <div className={sectionStyles.links}>
          <Link to={`/art?${query}#add-picture`} className="btn btn-primary">
            <Icon name="plus" size={18} />
            {copy.strip.add}
          </Link>
          <Link to={`/art?${query}`} className="btn btn-secondary">
            <Icon name="palette" size={18} />
            {copy.strip.open}
          </Link>
        </div>
      </div>
    </section>
  );
}
