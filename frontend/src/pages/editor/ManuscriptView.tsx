import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Icon } from '../../components/Icon';
import { ManuscriptDownload } from '../../components/ManuscriptDownload';
import { editor } from '../../content/site';
import { describeError } from '../../lib/describe-error';
import {
  CHAPTER_SUMMARY_MAX,
  CHAPTER_TITLE_MAX,
  chapterLabel,
  createChapter,
  createScene,
  deleteChapter,
  deleteScene,
  moveItem,
  reorderChapters,
  reorderScenes,
  sceneLabel,
  updateChapter,
  type ManuscriptChapter,
} from '../../lib/manuscript';
import { describeWords } from '../../lib/words';
import { useEditor } from './context';
import styles from './ManuscriptView.module.css';

const copy = editor.manuscript;

/**
 * The shape of the book: every chapter with its scenes, in reading order.
 * Chapters and scenes move with arrow buttons (so a keyboard can do it), a
 * chapter's title and summary are edited in place, a scene opens on the
 * writing page, and anything can be deleted after a confirmation. Every
 * change asks the shell to reload the tree, so the rail's counts follow.
 * Once there is a chapter, the whole book can be downloaded as one file.
 */
export function ManuscriptView() {
  const { story, manuscript, reload, setChapters } = useEditor();
  const navigate = useNavigate();
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** Runs one change against the API; a refusal is shown at the top of the view. */
  const change = async (action: () => Promise<void>) => {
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

  const moveChapter = (chapters: ManuscriptChapter[], index: number, delta: -1 | 1) =>
    change(async () => {
      const order = moveItem(
        chapters.map((c) => c.id),
        index,
        delta,
      );
      setChapters(await reorderChapters(story.id, order));
    });

  const moveScene = (chapter: ManuscriptChapter, index: number, delta: -1 | 1) =>
    change(async () => {
      await reorderScenes(
        chapter.id,
        moveItem(
          chapter.scenes.map((s) => s.id),
          index,
          delta,
        ),
      );
      await reload();
    });

  const addScene = (chapter: ManuscriptChapter) =>
    change(async () => {
      const scene = await createScene(chapter.id);
      await reload();
      navigate(`/stories/${story.id}/write/${scene.id}`);
    });

  return (
    <section className={styles.view} aria-labelledby="manuscript-heading">
      <header className={`mist ${styles.head}`}>
        <h2 id="manuscript-heading">{copy.heading}</h2>
        <p className={styles.intro}>{copy.intro}</p>
      </header>

      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      {manuscript.state === 'loading' ? (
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
      {manuscript.state === 'ready' && manuscript.chapters.length === 0 ? (
        <p className={`mist ${styles.quiet}`}>{copy.empty}</p>
      ) : null}
      {manuscript.state === 'ready' && manuscript.chapters.length > 0 ? (
        <ol className={styles.chapters}>
          {manuscript.chapters.map((chapter, index) => (
            <ChapterCard
              key={chapter.id}
              storyId={story.id}
              chapter={chapter}
              index={index}
              count={manuscript.chapters.length}
              busy={busy}
              onMove={(delta) => moveChapter(manuscript.chapters, index, delta)}
              onMoveScene={(sceneIndex, delta) => moveScene(chapter, sceneIndex, delta)}
              onAddScene={() => addScene(chapter)}
              onChanged={() => change(reload)}
              onDeleteScene={(sceneId) =>
                change(async () => {
                  await deleteScene(sceneId);
                  await reload();
                })
              }
              onDelete={() =>
                change(async () => {
                  await deleteChapter(chapter.id);
                  await reload();
                })
              }
            />
          ))}
        </ol>
      ) : null}

      <AddChapterForm
        storyId={story.id}
        disabled={manuscript.state !== 'ready'}
        onAdded={() => change(reload)}
      />

      {manuscript.state === 'ready' && manuscript.chapters.length > 0 ? (
        <ManuscriptDownload story={story} />
      ) : null}
    </section>
  );
}

function ChapterCard({
  storyId,
  chapter,
  index,
  count,
  busy,
  onMove,
  onMoveScene,
  onAddScene,
  onChanged,
  onDeleteScene,
  onDelete,
}: {
  storyId: string;
  chapter: ManuscriptChapter;
  index: number;
  count: number;
  busy: boolean;
  onMove: (delta: -1 | 1) => void;
  onMoveScene: (sceneIndex: number, delta: -1 | 1) => void;
  onAddScene: () => void;
  onChanged: () => void;
  onDeleteScene: (sceneId: string) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState<{ kind: 'chapter' } | { kind: 'scene'; id: string } | null>(
    null,
  );
  const label = chapterLabel(chapter, index);
  const heading = `chapter-${chapter.id}`;

  return (
    <li className={`card ${styles.chapter}`} aria-labelledby={heading}>
      <div className={styles.chapterHead}>
        <div className={styles.chapterTitle}>
          <span className="eyebrow">Chapter {index + 1}</span>
          <h3 id={heading}>{label}</h3>
          <span className={styles.words}>{describeWords(chapter.wordCount)}</span>
        </div>
        <div className={styles.tools} role="group" aria-label={`${label}: arrange`}>
          <button
            type="button"
            className={`btn btn-secondary ${styles.tool}`}
            aria-label={`${copy.moveUp}: ${label}`}
            disabled={busy || index === 0}
            onClick={() => onMove(-1)}
          >
            <Icon name="arrowUp" size={18} />
          </button>
          <button
            type="button"
            className={`btn btn-secondary ${styles.tool}`}
            aria-label={`${copy.moveDown}: ${label}`}
            disabled={busy || index === count - 1}
            onClick={() => onMove(1)}
          >
            <Icon name="arrowDown" size={18} />
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            aria-expanded={editing}
            onClick={() => setEditing((on) => !on)}
          >
            <Icon name="pen" size={18} />
            {editing ? copy.cancel : copy.edit}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            aria-label={`${copy.deleteChapter}: ${label}`}
            disabled={busy}
            onClick={() => setConfirming({ kind: 'chapter' })}
          >
            <Icon name="trash" size={18} />
            {copy.deleteChapter}
          </button>
        </div>
      </div>

      {chapter.summary && !editing ? <p className={styles.summary}>{chapter.summary}</p> : null}
      {editing ? (
        <ChapterForm
          chapter={chapter}
          onSaved={() => {
            setEditing(false);
            onChanged();
          }}
        />
      ) : null}

      {chapter.scenes.length === 0 ? (
        <p className={styles.noScenes}>{copy.noScenes}</p>
      ) : (
        <ol className={styles.scenes}>
          {chapter.scenes.map((scene, sceneIndex) => {
            const name = sceneLabel(scene, sceneIndex);
            return (
              <li key={scene.id} className={styles.scene}>
                <Link to={`/stories/${storyId}/write/${scene.id}`} className={styles.sceneLink}>
                  <span className={styles.sceneName}>{name}</span>
                  <span className={styles.sceneWords}>{describeWords(scene.wordCount)}</span>
                </Link>
                <div className={styles.sceneTools} role="group" aria-label={`${name}: arrange`}>
                  <button
                    type="button"
                    className={`btn btn-secondary ${styles.tool}`}
                    aria-label={`${copy.moveUp}: ${name}`}
                    disabled={busy || sceneIndex === 0}
                    onClick={() => onMoveScene(sceneIndex, -1)}
                  >
                    <Icon name="arrowUp" size={18} />
                  </button>
                  <button
                    type="button"
                    className={`btn btn-secondary ${styles.tool}`}
                    aria-label={`${copy.moveDown}: ${name}`}
                    disabled={busy || sceneIndex === chapter.scenes.length - 1}
                    onClick={() => onMoveScene(sceneIndex, 1)}
                  >
                    <Icon name="arrowDown" size={18} />
                  </button>
                  <button
                    type="button"
                    className={`btn btn-danger ${styles.tool}`}
                    aria-label={`${copy.deleteScene}: ${name}`}
                    disabled={busy}
                    onClick={() => setConfirming({ kind: 'scene', id: scene.id })}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <div className={styles.chapterFoot}>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={onAddScene}>
          <Icon name="plus" size={18} />
          {busy ? copy.addingScene : copy.addScene}
        </button>
        {chapter.scenes.length > 0 ? (
          <Link
            to={`/stories/${storyId}/chapters/${chapter.id}`}
            className="btn btn-secondary"
            aria-label={`${copy.readAsOne}: ${label}`}
          >
            <Icon name="book" size={18} />
            {copy.readAsOne}
          </Link>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirming !== null}
        words={confirming?.kind === 'scene' ? copy.confirmScene : copy.confirmChapter}
        busy={busy && confirming !== null}
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          if (confirming?.kind === 'scene') onDeleteScene(confirming.id);
          else onDelete();
          setConfirming(null);
        }}
      />
    </li>
  );
}

function ChapterForm({ chapter, onSaved }: { chapter: ManuscriptChapter; onSaved: () => void }) {
  const [title, setTitle] = useState(chapter.title);
  const [summary, setSummary] = useState(chapter.summary);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const id = `chapter-form-${chapter.id}`;

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const patch: { title?: string; summary?: string } = {};
    if (title.trim() !== chapter.title) patch.title = title.trim();
    if (summary !== chapter.summary) patch.summary = summary;
    if (Object.keys(patch).length === 0) {
      onSaved();
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await updateChapter(chapter.id, patch);
      onSaved();
    } catch (error) {
      setProblem(describeError(error));
      setBusy(false);
    }
  };

  return (
    <form
      className={styles.chapterForm}
      onSubmit={save}
      noValidate
      aria-label={`Edit ${chapterLabel(chapter, 0)}`}
    >
      <div className="field">
        <label htmlFor={`${id}-title`}>{copy.titleLabel}</label>
        <input
          id={`${id}-title`}
          className="input"
          type="text"
          value={title}
          maxLength={CHAPTER_TITLE_MAX}
          autoComplete="off"
          aria-describedby={`${id}-title-hint`}
          onChange={(event) => setTitle(event.target.value)}
        />
        <span id={`${id}-title-hint`} className="hint">
          {copy.titleHint}
        </span>
      </div>
      <div className="field">
        <label htmlFor={`${id}-summary`}>{copy.summaryLabel}</label>
        <textarea
          id={`${id}-summary`}
          className={`input ${styles.short}`}
          value={summary}
          maxLength={CHAPTER_SUMMARY_MAX}
          aria-describedby={`${id}-summary-hint`}
          onChange={(event) => setSummary(event.target.value)}
        />
        <span id={`${id}-summary-hint`} className="hint">
          {copy.summaryHint}
        </span>
      </div>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        <Icon name="check" size={18} />
        {busy ? copy.saving : copy.save}
      </button>
    </form>
  );
}

function AddChapterForm({
  storyId,
  disabled,
  onAdded,
}: {
  storyId: string;
  disabled: boolean;
  onAdded: () => void;
}) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await createChapter(storyId, { title: title.trim() });
      setTitle('');
      onAdded();
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className={`card ${styles.addForm}`}
      onSubmit={submit}
      noValidate
      aria-labelledby="add-chapter-heading"
    >
      <h3 id="add-chapter-heading">{copy.add.heading}</h3>
      <div className="field">
        <label htmlFor="new-chapter-title">{copy.add.titleLabel}</label>
        <input
          id="new-chapter-title"
          className="input"
          type="text"
          value={title}
          maxLength={CHAPTER_TITLE_MAX}
          autoComplete="off"
          aria-describedby="new-chapter-title-hint"
          onChange={(event) => setTitle(event.target.value)}
        />
        <span id="new-chapter-title-hint" className="hint">
          {copy.add.titleHint}
        </span>
      </div>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || disabled}>
        <Icon name="plus" size={18} />
        {busy ? copy.add.saving : copy.add.submit}
      </button>
    </form>
  );
}
