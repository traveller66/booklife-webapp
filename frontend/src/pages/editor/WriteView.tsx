import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { SceneDetailsForm } from '../../components/SceneDetailsForm';
import { editor } from '../../content/site';
import { ApiError, isUnreachable } from '../../lib/api';
import { listCharacters, type Character } from '../../lib/characters';
import { describeError } from '../../lib/describe-error';
import {
  AUTOSAVE_DELAY_MS,
  chapterLabel,
  diffProse,
  getScene,
  locateScene,
  SCENE_BODY_MAX,
  SCENE_TITLE_MAX,
  sceneLabel,
  updateScene,
  withScene,
  type Scene,
} from '../../lib/manuscript';
import { countWords, describePages, describeWords } from '../../lib/words';
import { useEditor } from './context';
import styles from './WriteView.module.css';

const copy = editor.write;

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; scene: Scene }
  | { state: 'missing' }
  | { state: 'failed'; message: string; retry: boolean };

/**
 * The writing page: one scene's prose in a wide, plain textarea, with the
 * title above, a live word and page count, and the scene's place in the
 * book (its chapter, the scene before and after). The words save themselves
 * a moment after typing stops, on Ctrl+S, on the Save button, and when the
 * page is left with changes pending. Under the prose, the scene's outline
 * card, so what the scene is for stays in view.
 */
export function WriteView() {
  const { sceneId = '' } = useParams();
  const { story, manuscript, setChapters } = useEditor();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [cast, setCast] = useState<Character[]>([]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    getScene(sceneId)
      .then((scene) => {
        if (cancelled) return;
        if (scene.storyId !== story.id) setLoaded({ state: 'missing' });
        else setLoaded({ state: 'ready', scene });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.kind === 'not_found') setLoaded({ state: 'missing' });
        else setLoaded({ state: 'failed', message: describeError(error), retry: isUnreachable(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [sceneId, story.id, attempt]);

  useEffect(() => {
    let cancelled = false;
    listCharacters(story.id)
      .then((characters) => {
        if (!cancelled) setCast(characters);
      })
      .catch(() => {
        // The cast is only for the point-of-view list; without it the list is simply empty.
      });
    return () => {
      cancelled = true;
    };
  }, [story.id]);

  const place = manuscript.state === 'ready' ? locateScene(manuscript.chapters, sceneId) : null;
  const manuscriptPath = `/stories/${story.id}/manuscript`;

  const saved = (scene: Scene) => {
    setLoaded({ state: 'ready', scene });
    if (manuscript.state === 'ready') setChapters(withScene(manuscript.chapters, scene));
  };

  return (
    <section className={styles.view} aria-labelledby="write-heading">
      <Link to={manuscriptPath} className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        {copy.back}
      </Link>

      {loaded.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.loading}
        </p>
      ) : null}
      {loaded.state === 'missing' ? (
        <div className={`mist ${styles.missing}`}>
          <h2 id="write-heading">{copy.notFound}</h2>
          <Link to={manuscriptPath} className="btn btn-primary">
            <Icon name="arrowLeft" size={18} />
            {copy.back}
          </Link>
        </div>
      ) : null}
      {loaded.state === 'failed' ? (
        <div className={`alert ${styles.failed}`} role="alert">
          <p>{loaded.message}</p>
          {loaded.retry ? (
            <button type="button" className="btn btn-secondary" onClick={retry}>
              Try again
            </button>
          ) : null}
        </div>
      ) : null}
      {loaded.state === 'ready' ? (
        <>
          <p className={`mist ${styles.place}`}>
            {place ? (
              <>
                <span className="eyebrow">
                  Chapter {place.chapterIndex + 1} · Scene {place.sceneIndex + 1}
                </span>
                <span className={styles.chapterName}>{chapterLabel(place.chapter, place.chapterIndex)}</span>
              </>
            ) : (
              <span className="eyebrow">{editor.eyebrow}</span>
            )}
          </p>
          <SceneEditor
            key={loaded.scene.id}
            scene={loaded.scene}
            name={sceneLabel(loaded.scene, place?.sceneIndex ?? 0)}
            onSaved={saved}
          />
          <nav className={styles.neighbours} aria-label="Scenes before and after">
            {place?.previous ? (
              <Link to={`/stories/${story.id}/write/${place.previous.id}`} className="btn btn-secondary">
                <Icon name="arrowLeft" size={18} />
                {copy.previous}
              </Link>
            ) : (
              <span />
            )}
            {place?.next ? (
              <Link to={`/stories/${story.id}/write/${place.next.id}`} className="btn btn-secondary">
                {copy.next}
                <Icon name="arrowRight" size={18} />
              </Link>
            ) : null}
          </nav>
          <details className={`card ${styles.about}`}>
            <summary className={styles.aboutSummary}>{copy.about}</summary>
            <SceneDetailsForm key={loaded.scene.id} scene={loaded.scene} cast={cast} onSaved={saved} />
          </details>
        </>
      ) : null}
    </section>
  );
}

type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

function SceneEditor({
  scene,
  name,
  onSaved,
}: {
  scene: Scene;
  /** "The lane", or "Scene 2" for an untitled scene: the form's accessible name. */
  name: string;
  onSaved: (scene: Scene) => void;
}) {
  const [title, setTitle] = useState(scene.title);
  const [body, setBody] = useState(scene.body);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [problem, setProblem] = useState<string | null>(null);

  const patch = diffProse(scene, title, body);
  const dirty = Object.keys(patch).length > 0;
  const words = countWords(body);
  const pages = describePages(words);

  // What the latest render knows, for the timer and the unmount flush.
  const latest = useRef({ patch, saving: false });
  latest.current.patch = patch;

  const save = useCallback(async () => {
    const pending = latest.current.patch;
    if (Object.keys(pending).length === 0 || latest.current.saving) return;
    latest.current.saving = true;
    setSaveState('saving');
    setProblem(null);
    try {
      const saved = await updateScene(scene.id, pending);
      setSaveState('saved');
      onSaved(saved);
    } catch (error) {
      setSaveState('failed');
      setProblem(describeError(error));
    } finally {
      latest.current.saving = false;
    }
  }, [scene.id, onSaved]);

  // Save a moment after the last change.
  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [title, body, dirty, save]);

  // Leaving the page with changes pending: send them, without waiting.
  useEffect(
    () => () => {
      const pending = latest.current.patch;
      if (Object.keys(pending).length > 0 && !latest.current.saving) {
        updateScene(scene.id, pending).catch(() => {
          // Nothing left to show it on; the next visit shows what was kept.
        });
      }
    },
    [scene.id],
  );

  const keys = (event: KeyboardEvent<HTMLElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void save();
    }
  };

  const status = dirty
    ? saveState === 'saving'
      ? copy.saving
      : copy.unsaved
    : saveState === 'saved'
      ? copy.saved
      : '';

  return (
    <form
      className={`card ${styles.editor}`}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      noValidate
      aria-labelledby="write-heading"
    >
      <h2 id="write-heading" className="visually-hidden">
        {name}
      </h2>
      <div className="field">
        <label htmlFor="scene-title">{copy.titleLabel}</label>
        <input
          id="scene-title"
          className={`input ${styles.title}`}
          type="text"
          value={title}
          maxLength={SCENE_TITLE_MAX}
          autoComplete="off"
          aria-describedby="scene-title-hint"
          onKeyDown={keys}
          onChange={(event) => setTitle(event.target.value)}
        />
        <span id="scene-title-hint" className="hint">
          {copy.titleHint}
        </span>
      </div>
      <div className="field">
        <label htmlFor="scene-body">{copy.bodyLabel}</label>
        <textarea
          id="scene-body"
          className={`input ${styles.body}`}
          value={body}
          maxLength={SCENE_BODY_MAX}
          spellCheck
          aria-describedby="scene-body-hint"
          onKeyDown={keys}
          onChange={(event) => setBody(event.target.value)}
        />
        <span id="scene-body-hint" className="hint">
          {copy.bodyHint}
        </span>
      </div>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <div className={styles.foot}>
        <p className={styles.count}>
          {describeWords(words)}
          {pages ? <span className={styles.pages}> · {pages}</span> : null}
        </p>
        <p className={styles.status} role="status">
          {status}
        </p>
        <button type="submit" className="btn btn-primary" disabled={!dirty || saveState === 'saving'}>
          <Icon name="check" size={18} />
          {saveState === 'saving' ? copy.saving : copy.saveNow}
        </button>
      </div>
    </form>
  );
}
