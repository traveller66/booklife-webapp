import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { BackendNotice } from '../components/BackendNotice';
import { CastSection } from '../components/CastSection';
import { Icon } from '../components/Icon';
import { stories as copy, storyKinds, storyStatuses } from '../content/site';
import { ApiError, isUnreachable } from '../lib/api';
import { describeError } from '../lib/describe-error';
import {
  deleteStory,
  diffStory,
  draftOf,
  getStory,
  isStoryKind,
  isStoryStatus,
  STORY_KINDS,
  STORY_STATUSES,
  SYNOPSIS_MAX,
  TITLE_MAX,
  updateStory,
  type Story,
  type StoryDraft,
} from '../lib/stories';
import { timeAgo } from '../lib/time';
import styles from './StoryPage.module.css';

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; story: Story }
  | { state: 'missing' }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * One story: rename it, say what kind it is and where it stands, write the
 * synopsis, put it away or bring it back, or delete it for good (after a
 * confirmation). Only the fields that changed are sent on save. Below the
 * story, its cast (step 13a).
 */
export function StoryPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    getStory(id)
      .then((story) => {
        if (!cancelled) setLoaded({ state: 'ready', story });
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

  return (
    <article className={`container ${styles.page}`}>
      <Link to="/stories" className={styles.back}>
        <Icon name="arrowLeft" size={18} />
        {copy.story.back}
      </Link>

      {loaded.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.story.loading}
        </p>
      ) : null}
      {loaded.state === 'unreachable' ? <BackendNotice onRetry={retry} /> : null}
      {loaded.state === 'missing' ? (
        <section className={`mist ${styles.missing}`}>
          <span className="eyebrow">{copy.eyebrow}</span>
          <h1>{copy.story.notFound}</h1>
          <Link to="/stories" className="btn btn-primary">
            <Icon name="arrowLeft" size={18} />
            {copy.story.back}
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
          <StoryEditor
            key={loaded.story.id}
            story={loaded.story}
            onSaved={(story) => setLoaded({ state: 'ready', story })}
            onDeleted={() => navigate('/stories')}
          />
          <CastSection storyId={loaded.story.id} />
        </>
      ) : null}
    </article>
  );
}

function StoryEditor({
  story,
  onSaved,
  onDeleted,
}: {
  story: Story;
  onSaved: (story: Story) => void;
  onDeleted: () => void;
}) {
  const [draft, setDraft] = useState<StoryDraft>(() => draftOf(story));
  const [busy, setBusy] = useState<'save' | 'archive' | 'delete' | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const confirm = useRef<HTMLDialogElement>(null);

  const set = <K extends keyof StoryDraft>(key: K, value: StoryDraft[K]) => {
    setNote(null);
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const patch = diffStory(story, draft);
    if (Object.keys(patch).length === 0) {
      setNote(copy.story.nothingToSave);
      return;
    }
    if (patch.title === '') {
      setProblem('A story needs a title.');
      return;
    }
    await run('save', () => updateStory(story.id, patch), copy.story.saved);
  };

  const archive = (archived: boolean) =>
    run('archive', () => updateStory(story.id, { archived }), copy.story.saved);

  const remove = async () => {
    setBusy('delete');
    setProblem(null);
    try {
      await deleteStory(story.id);
      confirm.current?.close();
      onDeleted();
    } catch (error) {
      confirm.current?.close();
      setProblem(describeError(error));
      setBusy(null);
    }
  };

  async function run(kind: 'save' | 'archive', action: () => Promise<Story>, done: string) {
    setBusy(kind);
    setProblem(null);
    setNote(null);
    try {
      const saved = await action();
      onSaved(saved);
      setDraft(draftOf(saved));
      setNote(done);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <header className={`mist ${styles.head}`}>
        <span className="eyebrow">{copy.eyebrow}</span>
        <h1>{story.title}</h1>
        <p className={styles.meta}>
          <span className="pill">{storyKinds[story.kind]}</span>
          <span className="pill pill--blue">{storyStatuses[story.status]}</span>
          {story.archivedAt ? <span className="pill">{copy.putAway}</span> : null}
          <time dateTime={story.updatedAt} className={styles.edited}>
            {copy.edited} {timeAgo(story.updatedAt)}
          </time>
        </p>
      </header>

      {story.archivedAt ? <p className={`mist ${styles.quiet}`}>{copy.story.archivedNote}</p> : null}

      <form className={`card ${styles.form}`} onSubmit={save} noValidate aria-label="Edit the story">
        <div className="field">
          <label htmlFor="title">{copy.story.titleLabel}</label>
          <input
            id="title"
            className="input"
            type="text"
            value={draft.title}
            maxLength={TITLE_MAX}
            autoComplete="off"
            aria-invalid={problem ? true : undefined}
            onChange={(event) => set('title', event.target.value)}
          />
        </div>
        <div className={styles.row}>
          <div className="field">
            <label htmlFor="kind">{copy.story.kindLabel}</label>
            <select
              id="kind"
              className="input"
              value={draft.kind}
              onChange={(event) => {
                if (isStoryKind(event.target.value)) set('kind', event.target.value);
              }}
            >
              {STORY_KINDS.map((value) => (
                <option key={value} value={value}>
                  {storyKinds[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="status">{copy.story.statusLabel}</label>
            <select
              id="status"
              className="input"
              value={draft.status}
              onChange={(event) => {
                if (isStoryStatus(event.target.value)) set('status', event.target.value);
              }}
            >
              {STORY_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {storyStatuses[value]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="synopsis">{copy.story.synopsisLabel}</label>
          <textarea
            id="synopsis"
            className="input"
            value={draft.synopsis}
            maxLength={SYNOPSIS_MAX}
            aria-describedby="synopsis-hint"
            onChange={(event) => set('synopsis', event.target.value)}
          />
          <span id="synopsis-hint" className="hint">
            {copy.story.synopsisHint}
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
            {busy === 'save' ? copy.story.saving : copy.story.save}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy !== null}
            onClick={() => archive(!story.archivedAt)}
          >
            <Icon name={story.archivedAt ? 'book' : 'archive'} size={18} />
            {story.archivedAt ? copy.story.unarchive : copy.story.archive}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy !== null}
            onClick={() => confirm.current?.showModal()}
          >
            <Icon name="trash" size={18} />
            {copy.story.delete}
          </button>
        </div>
      </form>

      <dialog ref={confirm} className={styles.confirm} aria-labelledby="confirm-heading">
        <h2 id="confirm-heading">{copy.story.confirm.heading}</h2>
        <p>{copy.story.confirm.text}</p>
        <div className={styles.actions}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => confirm.current?.close()}
            disabled={busy === 'delete'}
          >
            {copy.story.confirm.cancel}
          </button>
          <button type="button" className="btn btn-danger" onClick={remove} disabled={busy === 'delete'}>
            <Icon name="trash" size={18} />
            {busy === 'delete' ? copy.story.confirm.deleting : copy.story.confirm.confirm}
          </button>
        </div>
      </dialog>
    </>
  );
}
