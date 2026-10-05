import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { BackendNotice } from '../components/BackendNotice';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Icon } from '../components/Icon';
import { WorldEntriesSection } from '../components/WorldEntriesSection';
import { storyStatuses, worlds as copy } from '../content/site';
import { ApiError, isUnreachable } from '../lib/api';
import { describeError } from '../lib/describe-error';
import { titleCase } from '../lib/text';
import { timeAgo } from '../lib/time';
import type { EntrySummary } from '../lib/world-entries';
import { listEntries } from '../lib/world-entries';
import {
  deleteWorld,
  describeEntries,
  describeStoriesSetHere,
  diffWorld,
  draftOfWorld,
  getWorld,
  updateWorld,
  WORLD_DESCRIPTION_MAX,
  WORLD_NAME_MAX,
  WORLD_RULES_MAX,
  type StoryInWorld,
  type World,
  type WorldDraft,
} from '../lib/worlds';
import styles from './WorldPage.module.css';

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; world: World; stories: StoryInWorld[]; entries: EntrySummary[] }
  | { state: 'missing' }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * One world: its name, description and rules; everything in it, as a tree;
 * and the stories set there. The world and its entries load together, so
 * the counts in the header always match the tree below.
 */
export function WorldPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    Promise.all([getWorld(id), listEntries(id)])
      .then(([{ world, stories }, entries]) => {
        if (!cancelled) setLoaded({ state: 'ready', world, stories, entries });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (isUnreachable(error)) setLoaded({ state: 'unreachable' });
        else if (error instanceof ApiError && error.kind === 'not_found') setLoaded({ state: 'missing' });
        else setLoaded({ state: 'failed', message: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [id, attempt]);

  const setWorld = (world: World) =>
    setLoaded((current) => (current.state === 'ready' ? { ...current, world } : current));
  const setEntries = (entries: EntrySummary[]) =>
    setLoaded((current) =>
      current.state === 'ready'
        ? { ...current, entries, world: { ...current.world, entryCount: entries.length } }
        : current,
    );

  return (
    <article className={`container ${styles.page}`}>
      <Link to="/worlds" className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        {copy.world.back}
      </Link>

      {loaded.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.world.loading}
        </p>
      ) : null}
      {loaded.state === 'unreachable' ? <BackendNotice onRetry={retry} autoRetry={attempt === 0} /> : null}
      {loaded.state === 'missing' ? (
        <section className={`mist ${styles.missing}`}>
          <span className="eyebrow">{copy.eyebrow}</span>
          <h1>{copy.world.notFound}</h1>
          <Link to="/worlds" className="btn btn-primary">
            <Icon name="arrowLeft" size={18} />
            {copy.world.back}
          </Link>
        </section>
      ) : null}
      {loaded.state === 'failed' ? (
        <p className="alert" role="alert">
          {loaded.message}
        </p>
      ) : null}
      {loaded.state === 'ready' ? (
        <>
          <header className={`mist ${styles.head}`}>
            <span className="eyebrow">{copy.eyebrow}</span>
            <h1>{titleCase(loaded.world.name)}</h1>
            <p className={styles.meta}>
              {describeEntries(loaded.world.entryCount)} · {describeStoriesSetHere(loaded.stories.length)} ·{' '}
              <time dateTime={loaded.world.updatedAt}>
                {copy.list.edited} {timeAgo(loaded.world.updatedAt)}
              </time>
            </p>
          </header>
          <WorldForm
            key={loaded.world.id}
            world={loaded.world}
            onSaved={setWorld}
            onDeleted={() => navigate('/worlds')}
          />
          <WorldEntriesSection worldId={loaded.world.id} entries={loaded.entries} onChange={setEntries} />
          <StoriesHere stories={loaded.stories} />
        </>
      ) : null}
    </article>
  );
}

function WorldForm({
  world,
  onSaved,
  onDeleted,
}: {
  world: World;
  onSaved: (world: World) => void;
  onDeleted: () => void;
}) {
  const [draft, setDraft] = useState<WorldDraft>(() => draftOfWorld(world));
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const set = <K extends keyof WorldDraft>(key: K, value: WorldDraft[K]) => {
    setNote(null);
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const patch = diffWorld(world, draft);
    if (Object.keys(patch).length === 0) {
      setNote(copy.world.nothingToSave);
      return;
    }
    if (patch.name === '') {
      setProblem('A world needs a name.');
      return;
    }
    setBusy('save');
    setProblem(null);
    setNote(null);
    try {
      const saved = await updateWorld(world.id, patch);
      onSaved(saved);
      setDraft(draftOfWorld(saved));
      setNote(copy.world.saved);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy('delete');
    setProblem(null);
    try {
      await deleteWorld(world.id);
      setConfirming(false);
      onDeleted();
    } catch (error) {
      setConfirming(false);
      setProblem(describeError(error));
      setBusy(null);
    }
  };

  return (
    <>
      <form className={`card ${styles.form}`} onSubmit={save} noValidate aria-label="Edit the world">
        <div className="field">
          <label htmlFor="world-name">{copy.world.nameLabel}</label>
          <input
            id="world-name"
            className="input"
            type="text"
            value={draft.name}
            maxLength={WORLD_NAME_MAX}
            autoComplete="off"
            aria-invalid={problem ? true : undefined}
            onChange={(event) => set('name', event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="world-description">{copy.world.descriptionLabel}</label>
          <textarea
            id="world-description"
            className="input"
            value={draft.description}
            maxLength={WORLD_DESCRIPTION_MAX}
            aria-describedby="world-description-hint"
            onChange={(event) => set('description', event.target.value)}
          />
          <span id="world-description-hint" className="hint">
            {copy.world.descriptionHint}
          </span>
        </div>
        <div className="field">
          <label htmlFor="world-rules">{copy.world.rulesLabel}</label>
          <textarea
            id="world-rules"
            className={`input ${styles.rules}`}
            value={draft.rules}
            maxLength={WORLD_RULES_MAX}
            aria-describedby="world-rules-hint"
            onChange={(event) => set('rules', event.target.value)}
          />
          <span id="world-rules-hint" className="hint">
            {copy.world.rulesHint}
          </span>
        </div>

        {problem ? (
          <p className="alert" role="alert">
            {problem}
          </p>
        ) : null}
        <p className={styles.note} role="status">
          {note ?? ''}
        </p>

        <div className={styles.actions}>
          <button type="submit" className="btn btn-primary" disabled={busy !== null}>
            <Icon name="check" size={18} />
            {busy === 'save' ? copy.world.saving : copy.world.save}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy !== null}
            onClick={() => setConfirming(true)}
          >
            <Icon name="trash" size={18} />
            {copy.world.delete}
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={confirming}
        words={copy.world.confirm}
        busy={busy === 'delete'}
        onCancel={() => setConfirming(false)}
        onConfirm={remove}
      />
    </>
  );
}

function StoriesHere({ stories }: { stories: StoryInWorld[] }) {
  return (
    <section className={styles.stories} aria-labelledby="stories-here-heading">
      <h2 id="stories-here-heading" className="mist">
        {copy.storiesHere.heading}
      </h2>
      {stories.length === 0 ? (
        <p className={`mist ${styles.quiet}`}>{copy.storiesHere.empty}</p>
      ) : (
        <ul className={styles.storyList}>
          {stories.map((story) => (
            <li key={story.id} className={`card ${styles.story}`}>
              <Link to={`/stories/${story.id}`} className={styles.storyLink}>
                <span className={styles.storyTitle}>{titleCase(story.title)}</span>{' '}
                <span className={styles.storyMeta}>
                  <span className="pill pill--blue">{storyStatuses[story.status]}</span>
                  {story.archived ? <span className="pill">{copy.storiesHere.putAway}</span> : null}
                  <Icon name="arrowRight" size={18} className={styles.arrow} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
