import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { editor } from '../../content/site';
import { isUnreachable } from '../../lib/api';
import { describeError } from '../../lib/describe-error';
import {
  chapterLabel,
  diffProse,
  getScene,
  SCENE_BODY_MAX,
  sceneLabel,
  withScene,
  type ManuscriptChapter,
  type Scene,
} from '../../lib/manuscript';
import { countWords, describePages, describeWords } from '../../lib/words';
import { useSceneAutosave } from './autosave';
import { DraftNotice } from './DraftNotice';
import { useEditor } from './context';
import styles from './ChapterView.module.css';

const copy = editor.chapter;
const write = editor.write;

/**
 * A chapter read as one, as Scrivener's Scrivenings: every scene of the
 * chapter one after another on one sheet, in the book's order, with a scene
 * break between them (step 29b). Each scene is still its own scene: its own
 * box that grows with its words, its own count, and its own save a moment
 * after typing stops in it (the writing page's autosave, shared). A scene's
 * title and outline stay on the writing page, one link away.
 *
 * The chapter and its order come from the tree the shell already holds; the
 * prose of each scene is fetched once, and only for scenes new to the page,
 * so a save never reloads what is being typed.
 */
export function ChapterView() {
  const { chapterId = '' } = useParams();
  // A fresh page for each chapter, so nothing typed in one is shown in another.
  return <ChapterPage key={chapterId} chapterId={chapterId} />;
}

function ChapterPage({ chapterId }: { chapterId: string }) {
  const { story, manuscript, reload, setChapters } = useEditor();
  const [scenes, setScenes] = useState<Readonly<Record<string, Scene>>>({});
  const [failure, setFailure] = useState<{ message: string; retry: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const chapters = manuscript.state === 'ready' ? manuscript.chapters : [];
  const index = chapters.findIndex((c) => c.id === chapterId);
  const chapter: ManuscriptChapter | null = chapters[index] ?? null;
  const ids = chapter ? chapter.scenes.map((s) => s.id).join(',') : '';
  const manuscriptPath = `/stories/${story.id}/manuscript`;

  // The scenes already on the page, read by the fetch below without making it run on every save.
  const open = useRef(scenes);
  useEffect(() => {
    open.current = scenes;
  }, [scenes]);

  useEffect(() => {
    const wanted = ids === '' ? [] : ids.split(',').filter((id) => !(id in open.current));
    if (wanted.length === 0) return;
    let cancelled = false;
    setFailure(null);
    Promise.all(wanted.map((id) => getScene(id)))
      .then((found) => {
        if (cancelled) return;
        setScenes((before) => ({ ...before, ...Object.fromEntries(found.map((s) => [s.id, s])) }));
      })
      .catch((error: unknown) => {
        if (!cancelled) setFailure({ message: describeError(error), retry: isUnreachable(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [ids, attempt]);

  const saved = (scene: Scene) => {
    setScenes((before) => ({ ...before, [scene.id]: scene }));
    if (manuscript.state === 'ready') setChapters(withScene(manuscript.chapters, scene));
  };

  const ready = chapter !== null && chapter.scenes.every((s) => s.id in scenes);
  const previous = index > 0 ? chapters[index - 1] : undefined;
  const next = index >= 0 ? chapters[index + 1] : undefined;
  const pages = chapter ? describePages(chapter.wordCount) : '';

  return (
    <section className={styles.view} aria-labelledby="chapter-heading">
      <Link to={manuscriptPath} className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        {copy.back}
      </Link>

      {manuscript.state === 'loading' || (chapter && !ready && !failure) ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.loading}
        </p>
      ) : null}
      {manuscript.state === 'failed' ? (
        <div className={`alert ${styles.failed}`} role="alert">
          <p>{manuscript.message}</p>
          {manuscript.retry ? (
            <button type="button" className="btn btn-secondary" onClick={() => void reload()}>
              Try again
            </button>
          ) : null}
        </div>
      ) : null}
      {manuscript.state === 'ready' && !chapter ? (
        <div className={`mist ${styles.missing}`}>
          <h2 id="chapter-heading">{copy.notFound}</h2>
          <Link to={manuscriptPath} className="btn btn-primary">
            <Icon name="arrowLeft" size={18} />
            {copy.back}
          </Link>
        </div>
      ) : null}
      {failure ? (
        <div className={`alert ${styles.failed}`} role="alert">
          <p>{failure.message}</p>
          {failure.retry ? (
            <button type="button" className="btn btn-secondary" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          ) : null}
        </div>
      ) : null}

      {chapter ? (
        <>
          <header className={`mist ${styles.head}`}>
            <span className="eyebrow">Chapter {index + 1}</span>
            <h2 id="chapter-heading">{chapterLabel(chapter, index)}</h2>
            <p className={styles.count}>
              {describeWords(chapter.wordCount)}
              {pages ? <span className={styles.pages}> · {pages}</span> : null}
            </p>
            {chapter.summary ? <p className={styles.summary}>{chapter.summary}</p> : null}
            <p className={styles.intro}>{copy.intro}</p>
          </header>

          {chapter.scenes.length === 0 ? (
            <p className={`mist ${styles.quiet}`}>
              {copy.noScenes} <Link to={manuscriptPath}>{editor.nav.manuscript}</Link>
            </p>
          ) : null}
          {ready && chapter.scenes.length > 0 ? (
            <div className={`card ${styles.sheet}`}>
              {chapter.scenes.map((summary, sceneIndex) => (
                <Fragment key={summary.id}>
                  {sceneIndex > 0 ? (
                    <p className={styles.break} role="separator" aria-label={copy.sceneBreak}>
                      <span aria-hidden="true">* * *</span>
                    </p>
                  ) : null}
                  <SceneText
                    storyId={story.id}
                    scene={scenes[summary.id]!}
                    name={sceneLabel(summary, sceneIndex)}
                    onSaved={saved}
                  />
                </Fragment>
              ))}
            </div>
          ) : null}

          <nav className={styles.neighbours} aria-label={copy.neighbours}>
            {previous ? (
              <Link to={`/stories/${story.id}/chapters/${previous.id}`} className="btn btn-secondary">
                <Icon name="arrowLeft" size={18} />
                {copy.previous}
              </Link>
            ) : (
              <span />
            )}
            {next ? (
              <Link to={`/stories/${story.id}/chapters/${next.id}`} className="btn btn-secondary">
                {copy.next}
                <Icon name="arrowRight" size={18} />
              </Link>
            ) : null}
          </nav>
        </>
      ) : null}
    </section>
  );
}

/** One scene of the chapter: its name, its prose in a box that grows with it, its count and its save. */
function SceneText({
  storyId,
  scene,
  name,
  onSaved,
}: {
  storyId: string;
  scene: Scene;
  /** "The Lane", or "Scene 2" for an untitled scene: the heading, and the box's name. */
  name: string;
  onSaved: (scene: Scene) => void;
}) {
  const [body, setBody] = useState(scene.body);
  const patch = diffProse(scene, scene.title, body);
  const { dirty, saveState, problem, retrying, save } = useSceneAutosave(scene.id, patch, onSaved);
  const words = countWords(body);
  const box = useRef<HTMLTextAreaElement>(null);
  const heading = `scene-${scene.id}`;

  // The box is as tall as its words, so the chapter reads as one page rather than a stack of scrollers.
  useLayoutEffect(() => {
    const fit = () => {
      const el = box.current;
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [body]);

  const keys = (event: KeyboardEvent<HTMLElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void save();
    }
  };

  const status = dirty
    ? saveState === 'saving'
      ? write.saving
      : retrying
        ? write.retrying
        : write.unsaved
    : saveState === 'saved'
      ? write.saved
      : '';

  return (
    <section className={styles.scene} aria-labelledby={heading}>
      <div className={styles.sceneHead}>
        <h3 id={heading} className={styles.sceneName}>
          {name}
        </h3>
        <Link
          to={`/stories/${storyId}/write/${scene.id}`}
          className={styles.own}
          aria-label={`${copy.openScene}: ${name}`}
        >
          <Icon name="pen" size={16} />
          {copy.openScene}
        </Link>
      </div>
      <textarea
        ref={box}
        className={`input ${styles.body}`}
        value={body}
        maxLength={SCENE_BODY_MAX}
        spellCheck
        aria-labelledby={heading}
        onKeyDown={keys}
        onChange={(event) => setBody(event.target.value)}
      />
      <DraftNotice
        scene={scene}
        onRestore={(draft) => {
          if (draft.body !== undefined) setBody(draft.body);
        }}
      />
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <div className={styles.foot}>
        <span className={styles.words}>{describeWords(words)}</span>
        <span className={styles.status} role="status">
          {status}
        </span>
      </div>
    </section>
  );
}
