import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { worlds as copy } from '../content/site';
import { isUnreachable } from '../lib/api';
import { describeError } from '../lib/describe-error';
import { updateStory, type Story } from '../lib/stories';
import { titleCase } from '../lib/text';
import { listWorlds, type World } from '../lib/worlds';
import { Icon } from './Icon';
import styles from './StoryWorldSection.module.css';

type Worlds =
  | { state: 'loading' }
  | { state: 'ready'; worlds: World[] }
  | { state: 'failed'; message: string; retry: boolean };

/**
 * Where a story is set, on its overview: a choice of the writer's worlds
 * (or none), saved the moment it changes, with a link into the world
 * chosen and a way to build a new one. The story has already loaded, so an
 * unreachable backend here is a passing fault, shown with a retry.
 */
export function StoryWorldSection({ story, onSaved }: { story: Story; onSaved: (story: Story) => void }) {
  const [worlds, setWorlds] = useState<Worlds>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setWorlds({ state: 'loading' });
    listWorlds()
      .then((list) => {
        if (!cancelled) setWorlds({ state: 'ready', worlds: list });
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setWorlds({ state: 'failed', message: describeError(error), retry: isUnreachable(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const choose = async (value: string) => {
    const worldId = value === '' ? null : value;
    if (worldId === story.worldId) return;
    setBusy(true);
    setProblem(null);
    setNote(null);
    try {
      onSaved(await updateStory(story.id, { worldId }));
      setNote(copy.storyWorld.saved);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const chosen = worlds.state === 'ready' ? worlds.worlds.find((w) => w.id === story.worldId) : undefined;

  return (
    <section className={styles.section} aria-labelledby="story-world-heading">
      <header className={`mist ${styles.head}`}>
        <h2 id="story-world-heading">{copy.storyWorld.heading}</h2>
        <p className={styles.intro}>{copy.storyWorld.intro}</p>
      </header>

      <div className={`card ${styles.card}`}>
        {worlds.state === 'loading' ? (
          <p className={styles.quiet} role="status">
            {copy.storyWorld.loading}
          </p>
        ) : null}
        {worlds.state === 'failed' ? (
          <div className={`alert ${styles.failed}`} role="alert">
            <p>{worlds.message}</p>
            {worlds.retry ? (
              <button type="button" className="btn btn-secondary" onClick={retry}>
                Try again
              </button>
            ) : null}
          </div>
        ) : null}
        {worlds.state === 'ready' ? (
          <>
            <div className={`field ${styles.field}`}>
              <label htmlFor="story-world">{copy.storyWorld.label}</label>
              <select
                id="story-world"
                className="input"
                value={story.worldId ?? ''}
                disabled={busy}
                onChange={(event) => void choose(event.target.value)}
              >
                <option value="">{copy.storyWorld.none}</option>
                {worlds.worlds.map((world) => (
                  <option key={world.id} value={world.id}>
                    {titleCase(world.name)}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.links}>
              {chosen ? (
                <Link to={`/worlds/${chosen.id}`} className="btn btn-secondary">
                  <Icon name="globe" size={18} />
                  {copy.storyWorld.open}
                </Link>
              ) : null}
              <Link to="/worlds" className="btn btn-secondary">
                <Icon name="plus" size={18} />
                {copy.storyWorld.build}
              </Link>
            </div>
          </>
        ) : null}
        {problem ? (
          <p className="alert" role="alert">
            {problem}
          </p>
        ) : null}
        <p className={styles.note} role="status">
          {busy ? copy.storyWorld.saving : (note ?? '')}
        </p>
      </div>
    </section>
  );
}
