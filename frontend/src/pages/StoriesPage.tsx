import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useStoriesTitle } from '../components/account-context';
import { BackendNotice } from '../components/BackendNotice';
import { Icon } from '../components/Icon';
import { StoryCard } from '../components/StoryCard';
import { YourName } from '../components/YourName';
import { findTool, site, stories as copy, storyKinds } from '../content/site';
import { isUnreachable } from '../lib/api';
import { describeError } from '../lib/describe-error';
import {
  createStory,
  isStoryKind,
  listStories,
  STORY_KINDS,
  TITLE_MAX,
  type Story,
  type StoryKind,
} from '../lib/stories';
import styles from './StoriesPage.module.css';

type Shelf =
  | { state: 'loading' }
  | { state: 'ready'; stories: Story[] }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * My Stories: the shelf. A form to start a story, the list newest-edit
 * first, and a switch between what is on the shelf and what is put away.
 * The first page in BookLife to talk to the backend.
 */
export function StoriesPage() {
  const tool = findTool('stories');
  const title = useStoriesTitle();
  const [archived, setArchived] = useState(false);
  const [shelf, setShelf] = useState<Shelf>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setShelf({ state: 'loading' });
    listStories(archived)
      .then((list) => {
        if (!cancelled) setShelf({ state: 'ready', stories: list });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (isUnreachable(error)) setShelf({ state: 'unreachable' });
        else
          setShelf({
            state: 'failed',
            message: error instanceof Error ? error.message : 'Something went wrong.',
          });
      });
    return () => {
      cancelled = true;
    };
  }, [archived, attempt]);

  const added = (story: Story) => {
    if (archived) setArchived(false);
    else
      setShelf((current) =>
        current.state === 'ready' ? { ...current, stories: [story, ...current.stories] } : current,
      );
  };

  return (
    <article className={`container ${styles.page}`}>
      <Link to="/#tools" className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        The Workshop
      </Link>

      <header className={`mist ${styles.head}`}>
        <span className={styles.icon}>
          <Icon name={tool?.icon ?? 'book'} size={34} />
        </span>
        <div>
          <span className="eyebrow">{title}</span>
          <h1>{copy.heading}</h1>
          <p className={styles.intro}>{copy.intro}</p>
        </div>
      </header>

      <YourName />

      <NewStoryForm onAdded={added} disabled={shelf.state === 'unreachable'} />

      <section className={styles.shelf} aria-labelledby="shelf-heading">
        <div className={styles.shelfHead}>
          <h2 id="shelf-heading" className="visually-hidden">
            {archived ? copy.views.archived : copy.views.shelf}
          </h2>
          <div className={styles.views} role="group" aria-label="Show">
            <button
              type="button"
              className={`btn ${archived ? 'btn-secondary' : 'btn-primary'}`}
              aria-pressed={!archived}
              onClick={() => setArchived(false)}
            >
              <Icon name="book" size={18} />
              {copy.views.shelf}
            </button>
            <button
              type="button"
              className={`btn ${archived ? 'btn-primary' : 'btn-secondary'}`}
              aria-pressed={archived}
              onClick={() => setArchived(true)}
            >
              <Icon name="archive" size={18} />
              {copy.views.archived}
            </button>
          </div>
        </div>

        {shelf.state === 'loading' ? (
          <p className={`mist ${styles.quiet}`} role="status">
            {copy.loading}
          </p>
        ) : null}
        {shelf.state === 'unreachable' ? <BackendNotice onRetry={retry} autoRetry={attempt === 0} /> : null}
        {shelf.state === 'failed' ? (
          <p className="alert" role="alert">
            {shelf.message}
          </p>
        ) : null}
        {shelf.state === 'ready' && shelf.stories.length === 0 ? (
          <p className={`mist ${styles.quiet}`}>{archived ? copy.empty.archived : copy.empty.shelf}</p>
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

function NewStoryForm({ onAdded, disabled }: { onAdded: (story: Story) => void; disabled: boolean }) {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<StoryKind>('novel');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setProblem('A story needs a title.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const story = await createStory({ title: trimmed, kind });
      setTitle('');
      onAdded(story);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={`card ${styles.form}`} onSubmit={submit} aria-labelledby="new-story-heading" noValidate>
      <h2 id="new-story-heading">{copy.newStory.heading}</h2>
      <div className="field">
        <label htmlFor="new-title">{copy.newStory.titleLabel}</label>
        <input
          id="new-title"
          className="input"
          type="text"
          value={title}
          maxLength={TITLE_MAX}
          autoComplete="off"
          aria-describedby="new-title-hint"
          aria-invalid={problem ? true : undefined}
          onChange={(event) => setTitle(event.target.value)}
        />
        <span id="new-title-hint" className="hint">
          {copy.newStory.titleHint}
        </span>
      </div>
      <div className="field">
        <label htmlFor="new-kind">{copy.newStory.kindLabel}</label>
        <select
          id="new-kind"
          className="input"
          value={kind}
          onChange={(event) => {
            if (isStoryKind(event.target.value)) setKind(event.target.value);
          }}
        >
          {STORY_KINDS.map((value) => (
            <option key={value} value={value}>
              {storyKinds[value]}
            </option>
          ))}
        </select>
      </div>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || disabled}>
        <Icon name="plus" size={18} />
        {busy ? copy.newStory.saving : copy.newStory.submit}
      </button>
    </form>
  );
}
