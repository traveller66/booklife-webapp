import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { BackendNotice } from '../components/BackendNotice';
import { Icon } from '../components/Icon';
import { StoryCard } from '../components/StoryCard';
import { characters as copy, findTool, site } from '../content/site';
import { isUnreachable } from '../lib/api';
import { describeError } from '../lib/describe-error';
import { listStories, type Story } from '../lib/stories';
import styles from './CharactersPage.module.css';

type Shelf =
  | { state: 'loading' }
  | { state: 'ready'; stories: Story[] }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * Characters, from the Workshop menu. Every character belongs to a story, so
 * this page is the way in: the shelf, each story a door to its cast.
 */
export function CharactersPage() {
  const tool = findTool('characters');
  const [shelf, setShelf] = useState<Shelf>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setShelf({ state: 'loading' });
    listStories()
      .then((stories) => {
        if (!cancelled) setShelf({ state: 'ready', stories });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (isUnreachable(error)) setShelf({ state: 'unreachable' });
        else setShelf({ state: 'failed', message: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return (
    <article className={`container ${styles.page}`}>
      <Link to="/#tools" className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        The workshop
      </Link>

      <header className={`mist ${styles.head}`}>
        <span className={styles.icon}>
          <Icon name={tool?.icon ?? 'people'} size={34} />
        </span>
        <div>
          <span className="eyebrow">{copy.eyebrow}</span>
          <h1>{copy.pick.heading}</h1>
          <p className={styles.intro}>{copy.pick.intro}</p>
        </div>
      </header>

      <section className={styles.shelf} aria-labelledby="pick-heading">
        <h2 id="pick-heading" className="visually-hidden">
          Your stories
        </h2>
        {shelf.state === 'loading' ? (
          <p className={`mist ${styles.quiet}`} role="status">
            {copy.pick.loading}
          </p>
        ) : null}
        {shelf.state === 'unreachable' ? <BackendNotice onRetry={retry} autoRetry={attempt === 0} /> : null}
        {shelf.state === 'failed' ? (
          <p className="alert" role="alert">
            {shelf.message}
          </p>
        ) : null}
        {shelf.state === 'ready' && shelf.stories.length === 0 ? (
          <div className={`mist ${styles.empty}`}>
            <p className={styles.quiet}>{copy.pick.empty}</p>
            <Link to="/stories" className="btn btn-primary">
              <Icon name="book" size={18} />
              {copy.pick.toShelf}
            </Link>
          </div>
        ) : null}
        {shelf.state === 'ready' && shelf.stories.length > 0 ? (
          <ul className={styles.grid}>
            {shelf.stories.map((story) => (
              <StoryCard key={story.id} story={story} />
            ))}
          </ul>
        ) : null}
      </section>

      <p className={`mist ${styles.promise}`}>{site.promise}</p>
    </article>
  );
}
