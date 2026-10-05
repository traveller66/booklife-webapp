import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { BackendNotice } from '../components/BackendNotice';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Icon } from '../components/Icon';
import { notebook as copy } from '../content/site';
import { ApiError, isUnreachable } from '../lib/api';
import { describeError } from '../lib/describe-error';
import {
  deleteNote,
  diffNote,
  draftOfNote,
  getNote,
  hasWords,
  NOTE_BODY_MAX,
  NOTE_SOURCE_MAX,
  NOTE_TITLE_MAX,
  noteHeading,
  tagsProblem,
  updateNote,
  type Note,
  type NoteDraft,
} from '../lib/notes';
import { listStories, type Story } from '../lib/stories';
import { titleCase } from '../lib/text';
import { timeAgo } from '../lib/time';
import styles from './NotePage.module.css';

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; note: Note }
  | { state: 'missing' }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * One note: its words, title, source, tags and story, all editable. Save
 * sends only what changed; delete asks first, then returns to the Notebook.
 */
export function NotePage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [stories, setStories] = useState<Story[]>([]);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    getNote(id)
      .then((note) => {
        if (!cancelled) setLoaded({ state: 'ready', note });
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

  useEffect(() => {
    let cancelled = false;
    listStories()
      .then((list) => {
        if (!cancelled) setStories(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return (
    <article className={`container ${styles.page}`}>
      <Link to="/notebook" className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        {copy.note.back}
      </Link>

      {loaded.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.note.loading}
        </p>
      ) : null}
      {loaded.state === 'unreachable' ? <BackendNotice onRetry={retry} autoRetry={attempt === 0} /> : null}
      {loaded.state === 'missing' ? (
        <section className={`mist ${styles.missing}`}>
          <span className="eyebrow">{copy.eyebrow}</span>
          <h1>{copy.note.notFound}</h1>
          <Link to="/notebook" className="btn btn-primary">
            <Icon name="arrowLeft" size={18} />
            {copy.note.back}
          </Link>
        </section>
      ) : null}
      {loaded.state === 'failed' ? (
        <p className="alert" role="alert">
          {loaded.message}
        </p>
      ) : null}
      {loaded.state === 'ready' ? (
        <NoteEditor
          key={loaded.note.id}
          note={loaded.note}
          stories={stories}
          onSaved={(note) => setLoaded({ state: 'ready', note })}
          onDeleted={() => navigate('/notebook')}
        />
      ) : null}
    </article>
  );
}

function NoteEditor({
  note,
  stories,
  onSaved,
  onDeleted,
}: {
  note: Note;
  stories: Story[];
  onSaved: (note: Note) => void;
  onDeleted: () => void;
}) {
  const [draft, setDraft] = useState<NoteDraft>(() => draftOfNote(note));
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const heading = noteHeading(note) || copy.list.untitled;
  // The note's story may be put away, and so missing from the shelf's list; it stays a choice.
  const shelf = stories.map((s) => ({ id: s.id, title: s.title }));
  const choices =
    note.storyId && !stories.some((s) => s.id === note.storyId)
      ? [...shelf, { id: note.storyId, title: note.storyTitle ?? '…' }]
      : shelf;

  const set = <K extends keyof NoteDraft>(key: K, value: NoteDraft[K]) => {
    setMessage(null);
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const patch = diffNote(note, draft);
    if (Object.keys(patch).length === 0) {
      setMessage(copy.note.nothingToSave);
      return;
    }
    if (!hasWords(draft)) {
      setProblem(copy.newNote.needsWords);
      return;
    }
    const tagTrouble = tagsProblem(draft.tags);
    if (tagTrouble) {
      setProblem(tagTrouble);
      return;
    }
    setBusy('save');
    setProblem(null);
    setMessage(null);
    try {
      const result = await updateNote(note.id, patch);
      onSaved(result);
      setDraft(draftOfNote(result));
      setMessage(copy.note.saved);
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
      await deleteNote(note.id);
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
      <header className={`mist ${styles.head}`}>
        <span className="eyebrow">{copy.note.eyebrow}</span>
        <h1>{note.title.trim() ? titleCase(heading) : heading}</h1>
        <p className={styles.meta}>
          {note.storyId && note.storyTitle ? (
            <>
              <Link to={`/stories/${encodeURIComponent(note.storyId)}`}>{titleCase(note.storyTitle)}</Link>
              <span aria-hidden="true"> · </span>
            </>
          ) : null}
          <time dateTime={note.updatedAt}>
            {copy.list.edited} {timeAgo(note.updatedAt)}
          </time>
        </p>
      </header>

      <form className={`card ${styles.form}`} onSubmit={save} noValidate aria-label="Edit the note">
        <div className="field">
          <label htmlFor="note-body">{copy.newNote.bodyLabel}</label>
          <textarea
            id="note-body"
            className={`input ${styles.body}`}
            value={draft.body}
            maxLength={NOTE_BODY_MAX}
            onChange={(event) => set('body', event.target.value)}
          />
        </div>
        <div className={styles.row}>
          <div className="field">
            <label htmlFor="note-title">{copy.newNote.titleLabel}</label>
            <input
              id="note-title"
              className="input"
              type="text"
              value={draft.title}
              maxLength={NOTE_TITLE_MAX}
              autoComplete="off"
              aria-describedby="note-title-hint"
              onChange={(event) => set('title', event.target.value)}
            />
            <span id="note-title-hint" className="hint">
              {copy.newNote.titleHint}
            </span>
          </div>
          <div className="field">
            <label htmlFor="note-tags">{copy.newNote.tagsLabel}</label>
            <input
              id="note-tags"
              className="input"
              type="text"
              value={draft.tags}
              autoComplete="off"
              aria-describedby="note-tags-hint"
              onChange={(event) => set('tags', event.target.value)}
            />
            <span id="note-tags-hint" className="hint">
              {copy.newNote.tagsHint}
            </span>
          </div>
        </div>
        <div className={styles.row}>
          <div className="field">
            <label htmlFor="note-source">{copy.newNote.sourceLabel}</label>
            <input
              id="note-source"
              className="input"
              type="text"
              value={draft.source}
              maxLength={NOTE_SOURCE_MAX}
              autoComplete="off"
              aria-describedby="note-source-hint"
              onChange={(event) => set('source', event.target.value)}
            />
            <span id="note-source-hint" className="hint">
              {copy.newNote.sourceHint}
            </span>
          </div>
          <div className="field">
            <label htmlFor="note-story">{copy.newNote.storyLabel}</label>
            <select
              id="note-story"
              className="input"
              value={draft.storyId}
              onChange={(event) => set('storyId', event.target.value)}
            >
              <option value="">{copy.newNote.noStory}</option>
              {choices.map((story) => (
                <option key={story.id} value={story.id}>
                  {titleCase(story.title)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {problem ? (
          <p className="alert" role="alert">
            {problem}
          </p>
        ) : null}
        <p className={styles.message} role="status">
          {message ?? ''}
        </p>

        <div className={styles.actions}>
          <button type="submit" className="btn btn-primary" disabled={busy !== null}>
            <Icon name="check" size={18} />
            {busy === 'save' ? copy.note.saving : copy.note.save}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy !== null}
            onClick={() => setConfirming(true)}
          >
            <Icon name="trash" size={18} />
            {copy.note.delete}
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={confirming}
        words={copy.note.confirm}
        busy={busy === 'delete'}
        onCancel={() => setConfirming(false)}
        onConfirm={remove}
      />
    </>
  );
}
