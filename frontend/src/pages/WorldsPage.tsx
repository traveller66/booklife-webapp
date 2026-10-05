import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { BackendNotice } from '../components/BackendNotice';
import { Icon } from '../components/Icon';
import { WorldCard } from '../components/WorldCard';
import { findTool, site, worlds as copy } from '../content/site';
import { isUnreachable } from '../lib/api';
import { describeError } from '../lib/describe-error';
import { createWorld, listWorlds, WORLD_NAME_MAX, type World } from '../lib/worlds';
import styles from './WorldsPage.module.css';

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; worlds: World[] }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * Worldbuilding: every world the writer has, newest edit first, and a form
 * to begin a new one. A world belongs to the writer rather than to one
 * story, so this is the way in; a story picks its world on its overview.
 */
export function WorldsPage() {
  const tool = findTool('worlds');
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    listWorlds()
      .then((list) => {
        if (!cancelled) setLoaded({ state: 'ready', worlds: list });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (isUnreachable(error)) setLoaded({ state: 'unreachable' });
        else setLoaded({ state: 'failed', message: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const added = (world: World) =>
    setLoaded((current) =>
      current.state === 'ready' ? { ...current, worlds: [world, ...current.worlds] } : current,
    );

  return (
    <article className={`container ${styles.page}`}>
      <Link to="/#tools" className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        {copy.list.back}
      </Link>

      <header className={`mist ${styles.head}`}>
        <span className={styles.icon}>
          <Icon name={tool?.icon ?? 'globe'} size={34} />
        </span>
        <div>
          <span className="eyebrow">{copy.eyebrow}</span>
          <h1>{copy.list.heading}</h1>
          <p className={styles.intro}>{copy.list.intro}</p>
        </div>
      </header>

      <NewWorldForm onAdded={added} disabled={loaded.state === 'unreachable'} />

      <section className={styles.list} aria-labelledby="worlds-heading">
        <h2 id="worlds-heading" className="visually-hidden">
          {copy.list.heading}
        </h2>
        {loaded.state === 'loading' ? (
          <p className={`mist ${styles.quiet}`} role="status">
            {copy.list.loading}
          </p>
        ) : null}
        {loaded.state === 'unreachable' ? <BackendNotice onRetry={retry} autoRetry={attempt === 0} /> : null}
        {loaded.state === 'failed' ? (
          <p className="alert" role="alert">
            {loaded.message}
          </p>
        ) : null}
        {loaded.state === 'ready' && loaded.worlds.length === 0 ? (
          <p className={`mist ${styles.quiet}`}>{copy.list.empty}</p>
        ) : null}
        {loaded.state === 'ready' && loaded.worlds.length > 0 ? (
          <ul className={styles.grid}>
            {loaded.worlds.map((world) => (
              <WorldCard key={world.id} world={world} />
            ))}
          </ul>
        ) : null}
      </section>

      <p className={`mist ${styles.promise}`}>{site.promise}</p>
    </article>
  );
}

function NewWorldForm({ onAdded, disabled }: { onAdded: (world: World) => void; disabled: boolean }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setProblem('A world needs a name.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const world = await createWorld({ name: trimmed });
      setName('');
      onAdded(world);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={`card ${styles.form}`} onSubmit={submit} aria-labelledby="new-world-heading" noValidate>
      <h2 id="new-world-heading">{copy.newWorld.heading}</h2>
      <div className="field">
        <label htmlFor="new-world-name">{copy.newWorld.nameLabel}</label>
        <input
          id="new-world-name"
          className="input"
          type="text"
          value={name}
          maxLength={WORLD_NAME_MAX}
          autoComplete="off"
          aria-describedby="new-world-name-hint"
          aria-invalid={problem ? true : undefined}
          onChange={(event) => setName(event.target.value)}
        />
        <span id="new-world-name-hint" className="hint">
          {copy.newWorld.nameHint}
        </span>
      </div>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || disabled}>
        <Icon name="plus" size={18} />
        {busy ? copy.newWorld.saving : copy.newWorld.submit}
      </button>
    </form>
  );
}
