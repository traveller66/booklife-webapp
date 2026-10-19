import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { editor } from '../content/site';
import { describeError } from '../lib/describe-error';
import {
  chapterLabel,
  createChapter,
  createScene,
  sceneLabel,
  type ManuscriptChapter,
} from '../lib/manuscript';
import type { ManuscriptState } from '../pages/editor/context';
import styles from './Binder.module.css';
import { Icon } from './Icon';

const copy = editor.binder;

interface BinderProps {
  storyId: string;
  manuscript: ManuscriptState;
  /** Fetch the tree again after a chapter or scene is added. */
  reload(): Promise<void>;
}

/**
 * The book down the left of the editor, as Scrivener's binder: every chapter,
 * opened or closed, with its scenes as links to the writing page, the one
 * being written marked. A scene or a chapter can be added from here; a new
 * scene opens at once. On a wide screen it stands in the rail; on a phone a
 * button opens it as a drawer from the left, closed again by any move.
 */
export function Binder(props: BinderProps) {
  const drawer = useRef<HTMLDialogElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const headingId = useId();
  const { pathname } = useLocation();

  const close = () => {
    drawer.current?.close();
    setDrawerOpen(false);
  };

  // Opening a scene (or any other move) closes the drawer.
  useEffect(() => {
    drawer.current?.close();
    setDrawerOpen(false);
  }, [pathname]);

  return (
    <>
      <nav className={styles.panel} aria-labelledby={headingId}>
        <h2 id={headingId} className={styles.heading}>
          {copy.heading}
        </h2>
        <BookTree {...props} />
      </nav>

      {/* The wrapper is what hides on a wide screen: the global .btn comes later in the
          stylesheet than this module, so a display rule on the button itself would lose. */}
      <div className={styles.opener}>
        <button
          type="button"
          className="btn btn-secondary"
          aria-haspopup="dialog"
          onClick={() => {
            drawer.current?.showModal();
            setDrawerOpen(true);
          }}
        >
          <Icon name="book" size={18} />
          {copy.open}
        </button>
      </div>
      {/* A tap on the dimmed backdrop closes the drawer, as it does the menu sheet; keyboards
          have Escape (native to <dialog>) and the Close button. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
      <dialog
        ref={drawer}
        className={styles.drawer}
        aria-label={copy.heading}
        onClose={() => setDrawerOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <div className={styles.drawerInner}>
          <div className={styles.drawerHead}>
            <h2 className={styles.heading}>{copy.heading}</h2>
            <button type="button" className={styles.closeButton} aria-label={copy.close} onClick={close}>
              <Icon name="close" size={22} />
            </button>
          </div>
          {drawerOpen ? (
            <nav aria-label={copy.heading}>
              <BookTree {...props} />
            </nav>
          ) : null}
        </div>
      </dialog>
    </>
  );
}

function BookTree({ storyId, manuscript, reload }: BinderProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const prefix = useId();
  const current = /\/write\/([^/]+)$/.exec(pathname)?.[1] ?? null;
  const reading = /\/chapters\/([^/]+)$/.exec(pathname)?.[1] ?? null;
  const tree = useRef<HTMLDivElement>(null);

  // The scene being written stays in view in a long book, in the rail and in the drawer.
  useEffect(() => {
    tree.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [current, reading, manuscript.state]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await action();
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const toggle = (id: string) =>
    setClosed((before) => {
      const after = new Set(before);
      if (!after.delete(id)) after.add(id);
      return after;
    });

  const addScene = (chapter: ManuscriptChapter) =>
    run(async () => {
      const scene = await createScene(chapter.id);
      await reload();
      setClosed((before) => new Set([...before].filter((id) => id !== chapter.id)));
      navigate(`/stories/${storyId}/write/${scene.id}`);
    });

  const addChapter = () =>
    run(async () => {
      await createChapter(storyId);
      await reload();
    });

  if (manuscript.state === 'loading')
    return (
      <p className={styles.quiet} role="status">
        {copy.loading}
      </p>
    );
  if (manuscript.state === 'failed') return <p className={styles.quiet}>{manuscript.message}</p>;

  return (
    <div className={styles.tree} ref={tree}>
      {manuscript.chapters.length === 0 ? <p className={styles.quiet}>{copy.empty}</p> : null}
      <ol className={styles.chapters}>
        {manuscript.chapters.map((chapter, index) => {
          const open = !closed.has(chapter.id);
          const label = chapterLabel(chapter, index);
          const list = `${prefix}-${chapter.id}`;
          return (
            <li key={chapter.id}>
              <div className={styles.chapterRow}>
                <button
                  type="button"
                  className={styles.toggle}
                  aria-expanded={open}
                  aria-controls={list}
                  onClick={() => toggle(chapter.id)}
                >
                  <Icon
                    name="chevronDown"
                    size={16}
                    className={open ? styles.chevron : styles.chevronClosed}
                  />
                  <span>{label}</span>
                </button>
                <Link
                  to={`/stories/${storyId}/chapters/${chapter.id}`}
                  className={
                    chapter.id === reading ? `${styles.rowTool} ${styles.rowToolHere}` : styles.rowTool
                  }
                  aria-label={`${copy.read} ${label} ${copy.asOne}`}
                  aria-current={chapter.id === reading ? 'page' : undefined}
                >
                  <Icon name="book" size={16} />
                </Link>
                <button
                  type="button"
                  className={styles.rowTool}
                  aria-label={`${copy.addScene} ${label}`}
                  disabled={busy}
                  onClick={() => void addScene(chapter)}
                >
                  <Icon name="plus" size={16} />
                </button>
              </div>
              <ol id={list} className={styles.scenes} hidden={!open}>
                {chapter.scenes.map((scene, sceneIndex) => {
                  const here = scene.id === current;
                  return (
                    <li key={scene.id}>
                      <Link
                        to={`/stories/${storyId}/write/${scene.id}`}
                        className={here ? `${styles.scene} ${styles.sceneHere}` : styles.scene}
                        aria-current={here ? 'page' : undefined}
                      >
                        {sceneLabel(scene, sceneIndex)}
                      </Link>
                    </li>
                  );
                })}
                {chapter.scenes.length === 0 ? <li className={styles.none}>{copy.noScenes}</li> : null}
              </ol>
            </li>
          );
        })}
      </ol>
      <button type="button" className={styles.addChapter} disabled={busy} onClick={() => void addChapter()}>
        <Icon name="plus" size={16} />
        {busy ? copy.adding : copy.addChapter}
      </button>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
