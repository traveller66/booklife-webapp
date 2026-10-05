import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { BackendNotice } from '../components/BackendNotice';
import { Icon } from '../components/Icon';
import { NoteCard } from '../components/NoteCard';
import { findTool, notebook as copy, site } from '../content/site';
import { isUnreachable } from '../lib/api';
import { describeError } from '../lib/describe-error';
import {
  createNote,
  listNotes,
  listTags,
  NOTE_ADDED,
  NOTE_BODY_MAX,
  NOTE_SOURCE_MAX,
  NOTE_TITLE_MAX,
  parseTags,
  SEARCH_MAX,
  tagsProblem,
  type NoteSummary,
  type TagCount,
} from '../lib/notes';
import { listStories, type Story } from '../lib/stories';
import { titleCase } from '../lib/text';
import styles from './NotebookPage.module.css';

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; notes: NoteSummary[]; more: boolean }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * The Notebook: a form to jot a note, a search over every note (words, a
 * tag, a story, each kept in the address so Back and a bookmark work), and
 * the notes themselves, best match or newest first. A note's own page is
 * /notebook/:id; Jot in the header adds one from anywhere.
 */
export function NotebookPage() {
  const tool = findTool('notebook');
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const tag = params.get('tag') ?? '';
  const storyId = params.get('story') ?? '';
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [tags, setTags] = useState<TagCount[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    listNotes({ q, tag, storyId })
      .then(({ notes, more }) => {
        if (!cancelled) setLoaded({ state: 'ready', notes, more });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (isUnreachable(error)) setLoaded({ state: 'unreachable' });
        else setLoaded({ state: 'failed', message: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [q, tag, storyId, attempt]);

  // A note jotted from the header while this page is open joins the list.
  useEffect(() => {
    window.addEventListener(NOTE_ADDED, retry);
    return () => window.removeEventListener(NOTE_ADDED, retry);
  }, [retry]);

  // The tags and the shelf are helpers: when they cannot load, the page still works without them.
  useEffect(() => {
    let cancelled = false;
    listTags()
      .then((list) => {
        if (!cancelled) setTags(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [attempt]);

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

  /** Changes one part of the search in the address, keeping the others. */
  const filter = (key: 'q' | 'tag' | 'story', value: string) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    });

  const searching = q !== '' || tag !== '' || storyId !== '';
  const storyTitle =
    stories.find((s) => s.id === storyId)?.title ??
    (loaded.state === 'ready' ? loaded.notes.find((n) => n.storyId === storyId)?.storyTitle : null) ??
    null;

  return (
    <article className={`container ${styles.page}`}>
      <Link to="/#tools" className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        {copy.list.back}
      </Link>

      <header className={`mist ${styles.head}`}>
        <span className={styles.icon}>
          <Icon name={tool?.icon ?? 'notebook'} size={34} />
        </span>
        <div>
          <span className="eyebrow">{copy.eyebrow}</span>
          <h1>{copy.list.heading}</h1>
          <p className={styles.intro}>{copy.list.intro}</p>
        </div>
      </header>

      <NewNoteForm
        stories={stories}
        defaultStoryId={storyId}
        disabled={loaded.state === 'unreachable'}
        onAdded={retry}
      />

      <section className={styles.notes} aria-labelledby="notes-heading">
        <h2 id="notes-heading" className="visually-hidden">
          {copy.list.heading}
        </h2>
        <SearchForm key={q} q={q} onSearch={(value) => filter('q', value)} />

        {tags.length > 0 ? (
          <div className={`mist ${styles.tags}`}>
            <span className={styles.tagsLabel} id="tag-filter-label">
              {copy.search.tagsLabel}
            </span>
            <ul aria-labelledby="tag-filter-label">
              {tags.map((t) => (
                <li key={t.tag}>
                  <button
                    type="button"
                    className={t.tag === tag ? `${styles.chip} ${styles.chipOn}` : styles.chip}
                    aria-pressed={t.tag === tag}
                    onClick={() => filter('tag', t.tag === tag ? '' : t.tag)}
                  >
                    {t.tag} <span className={styles.count}>{t.count}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {storyId ? (
          <p className={`mist ${styles.storyFilter}`}>
            {copy.search.storyFilter} <strong>{storyTitle ? titleCase(storyTitle) : '…'}</strong>
          </p>
        ) : null}
        {searching ? (
          <button type="button" className={`btn btn-secondary ${styles.clear}`} onClick={() => setParams({})}>
            <Icon name="close" size={18} />
            {copy.search.clear}
          </button>
        ) : null}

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
        {loaded.state === 'ready' && loaded.notes.length === 0 ? (
          <p className={`mist ${styles.quiet}`}>{searching ? copy.list.noMatch : copy.list.empty}</p>
        ) : null}
        {loaded.state === 'ready' && loaded.notes.length > 0 ? (
          <ul className={styles.list}>
            {loaded.notes.map((note) => (
              <NoteCard key={note.id} note={note} />
            ))}
          </ul>
        ) : null}
        {loaded.state === 'ready' && loaded.more ? (
          <p className={`mist ${styles.quiet}`}>{copy.list.more}</p>
        ) : null}
      </section>

      <p className={`mist ${styles.promise}`}>{site.promise}</p>
    </article>
  );
}

function SearchForm({ q, onSearch }: { q: string; onSearch: (q: string) => void }) {
  const [text, setText] = useState(q);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSearch(text.trim());
  };
  return (
    <form role="search" className={`card ${styles.search}`} onSubmit={submit}>
      <div className="field">
        <label htmlFor="notes-search">{copy.search.label}</label>
        <div className={styles.searchRow}>
          <input
            id="notes-search"
            className="input"
            type="search"
            value={text}
            maxLength={SEARCH_MAX}
            autoComplete="off"
            aria-describedby="notes-search-hint"
            onChange={(event) => setText(event.target.value)}
          />
          <button type="submit" className="btn btn-primary">
            {copy.search.submit}
          </button>
        </div>
        <span id="notes-search-hint" className="hint">
          {copy.search.hint}
        </span>
      </div>
    </form>
  );
}

function NewNoteForm({
  stories,
  defaultStoryId,
  disabled,
  onAdded,
}: {
  stories: Story[];
  defaultStoryId: string;
  disabled: boolean;
  onAdded: () => void;
}) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tags, setTags] = useState('');
  const [source, setSource] = useState('');
  const [storyId, setStoryId] = useState(defaultStoryId);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [added, setAdded] = useState(false);

  // Searching by a story makes it the story a new note is tied to.
  useEffect(() => setStoryId(defaultStoryId), [defaultStoryId]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAdded(false);
    if (!/\S/.test(title) && !/\S/.test(body)) {
      setProblem(copy.newNote.needsWords);
      return;
    }
    const tagTrouble = tagsProblem(tags);
    if (tagTrouble) {
      setProblem(tagTrouble);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await createNote({ title, body, source, tags: parseTags(tags), storyId: storyId || null });
      setTitle('');
      setBody('');
      setTags('');
      setSource('');
      setAdded(true);
      onAdded();
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={`card ${styles.form}`} onSubmit={submit} aria-labelledby="new-note-heading" noValidate>
      <h2 id="new-note-heading">{copy.newNote.heading}</h2>
      <div className="field">
        <label htmlFor="new-note-body">{copy.newNote.bodyLabel}</label>
        <textarea
          id="new-note-body"
          className={`input ${styles.body}`}
          value={body}
          maxLength={NOTE_BODY_MAX}
          aria-describedby="new-note-body-hint"
          aria-invalid={problem === copy.newNote.needsWords ? true : undefined}
          onChange={(event) => {
            setBody(event.target.value);
            setAdded(false);
          }}
        />
        <span id="new-note-body-hint" className="hint">
          {copy.newNote.bodyHint}
        </span>
      </div>
      <div className="field">
        <label htmlFor="new-note-tags">{copy.newNote.tagsLabel}</label>
        <input
          id="new-note-tags"
          className="input"
          type="text"
          value={tags}
          autoComplete="off"
          aria-describedby="new-note-tags-hint"
          onChange={(event) => setTags(event.target.value)}
        />
        <span id="new-note-tags-hint" className="hint">
          {copy.newNote.tagsHint}
        </span>
      </div>
      <details className={styles.more} open={storyId !== '' ? true : undefined}>
        <summary>{copy.newNote.more}</summary>
        <div className={styles.row}>
          <div className="field">
            <label htmlFor="new-note-title">{copy.newNote.titleLabel}</label>
            <input
              id="new-note-title"
              className="input"
              type="text"
              value={title}
              maxLength={NOTE_TITLE_MAX}
              autoComplete="off"
              aria-describedby="new-note-title-hint"
              onChange={(event) => setTitle(event.target.value)}
            />
            <span id="new-note-title-hint" className="hint">
              {copy.newNote.titleHint}
            </span>
          </div>
        </div>
        <div className={styles.row}>
          <div className="field">
            <label htmlFor="new-note-source">{copy.newNote.sourceLabel}</label>
            <input
              id="new-note-source"
              className="input"
              type="text"
              value={source}
              maxLength={NOTE_SOURCE_MAX}
              autoComplete="off"
              aria-describedby="new-note-source-hint"
              onChange={(event) => setSource(event.target.value)}
            />
            <span id="new-note-source-hint" className="hint">
              {copy.newNote.sourceHint}
            </span>
          </div>
          <div className="field">
            <label htmlFor="new-note-story">{copy.newNote.storyLabel}</label>
            <select
              id="new-note-story"
              className="input"
              value={storyId}
              onChange={(event) => setStoryId(event.target.value)}
            >
              <option value="">{copy.newNote.noStory}</option>
              {stories.map((story) => (
                <option key={story.id} value={story.id}>
                  {titleCase(story.title)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </details>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <div className={styles.actions}>
        <button type="submit" className="btn btn-primary" disabled={busy || disabled}>
          <Icon name="plus" size={18} />
          {busy ? copy.newNote.saving : copy.newNote.submit}
        </button>
        <p className={styles.added} role="status">
          {added ? copy.newNote.added : ''}
        </p>
      </div>
    </form>
  );
}
