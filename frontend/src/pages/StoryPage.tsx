import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useNavigate, useParams } from 'react-router';
import { useStoriesTitle } from '../components/account-context';
import { BackendNotice } from '../components/BackendNotice';
import { Binder } from '../components/Binder';
import { EditorNav } from '../components/EditorNav';
import { Icon } from '../components/Icon';
import { editor, stories as copy, storyKinds, storyStatuses } from '../content/site';
import { ApiError, isUnreachable } from '../lib/api';
import { describeError } from '../lib/describe-error';
import { getManuscript, type ManuscriptChapter } from '../lib/manuscript';
import { getStory, type Story } from '../lib/stories';
import { titleCase } from '../lib/text';
import { timeAgo } from '../lib/time';
import type { EditorContext, ManuscriptState } from './editor/context';
import styles from './StoryPage.module.css';

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; story: Story }
  | { state: 'missing' }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * The book editor: the shell around one story. It loads the story and its
 * manuscript once, shows the title and the rail (with the binder, the book's
 * chapters and scenes, since step 28), and hands both to whichever
 * view the address names (overview, manuscript, a scene to write, the
 * outline) through the outlet context. The views change what they must and
 * hand the result back, so the counts on the rail stay true.
 */
export function StoryPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const storiesTitle = useStoriesTitle();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const manuscript = useManuscript(loaded.state === 'ready' ? id : null);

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

  if (loaded.state !== 'ready') {
    return (
      <article className={`container ${styles.page}`}>
        <Link to="/stories" className={`mist ${styles.back}`}>
          <Icon name="arrowLeft" size={18} />
          {copy.story.back}
        </Link>
        {loaded.state === 'loading' ? (
          <p className={`mist ${styles.quiet}`} role="status">
            {copy.story.loading}
          </p>
        ) : null}
        {loaded.state === 'unreachable' ? <BackendNotice onRetry={retry} autoRetry={attempt === 0} /> : null}
        {loaded.state === 'missing' ? (
          <section className={`mist ${styles.missing}`}>
            <span className="eyebrow">{storiesTitle}</span>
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
      </article>
    );
  }

  const { story } = loaded;
  const context: EditorContext = {
    story,
    setStory: (saved) => setLoaded({ state: 'ready', story: saved }),
    onDeleted: () => navigate('/stories'),
    manuscript: manuscript.state,
    reload: manuscript.reload,
    setChapters: manuscript.setChapters,
  };

  return (
    <article className={`container ${styles.page}`}>
      <Link to="/stories" className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        {copy.story.back}
      </Link>

      <header className={`mist ${styles.head}`}>
        <span className="eyebrow">{editor.eyebrow}</span>
        <h1>{titleCase(story.title)}</h1>
        <p className={styles.meta}>
          <span className="pill">{storyKinds[story.kind]}</span>
          <span className="pill pill--blue">{storyStatuses[story.status]}</span>
          {story.archivedAt ? <span className="pill">{copy.putAway}</span> : null}
          <time dateTime={story.updatedAt} className={styles.edited}>
            {copy.edited} {timeAgo(story.updatedAt)}
          </time>
        </p>
      </header>

      <div className={styles.editor}>
        <EditorNav
          storyId={story.id}
          chapters={manuscript.state.state === 'ready' ? manuscript.state.chapters : null}
          chapterCount={story.chapterCount}
          wordCount={story.wordCount}
          targetWords={story.targetWords}
          binder={<Binder storyId={story.id} manuscript={manuscript.state} reload={manuscript.reload} />}
        />
        <div className={styles.view}>
          <Outlet context={context} />
        </div>
      </div>
    </article>
  );
}

/**
 * The manuscript tree for a story, fetched once the story has loaded. A
 * reload keeps the tree on screen while the new one comes; only the first
 * load, or a reload after a failure, shows "loading".
 */
function useManuscript(storyId: string | null) {
  const [state, setState] = useState<ManuscriptState>({ state: 'loading' });
  const current = useRef(storyId);
  current.current = storyId;

  const load = useCallback(async (id: string) => {
    try {
      const chapters = await getManuscript(id);
      if (current.current === id) setState({ state: 'ready', chapters });
    } catch (error) {
      if (current.current === id)
        setState({ state: 'failed', message: describeError(error), retry: isUnreachable(error) });
    }
  }, []);

  useEffect(() => {
    setState({ state: 'loading' });
    if (storyId) void load(storyId);
  }, [storyId, load]);

  const reload = useCallback(async () => {
    const id = current.current;
    if (!id) return;
    setState((previous) => (previous.state === 'ready' ? previous : { state: 'loading' }));
    await load(id);
  }, [load]);

  const setChapters = useCallback(
    (chapters: ManuscriptChapter[]) => setState({ state: 'ready', chapters }),
    [],
  );

  return { state, reload, setChapters };
}
