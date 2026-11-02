import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { CastSection } from '../../components/CastSection';
import { Icon } from '../../components/Icon';
import { PicturesStrip } from '../../components/PicturesStrip';
import { StoryNotesSection } from '../../components/StoryNotesSection';
import { StoryWorldSection } from '../../components/StoryWorldSection';
import { art, stories as copy, storyKinds, storyStatuses } from '../../content/site';
import { describeError } from '../../lib/describe-error';
import {
  deleteStory,
  diffStory,
  draftOf,
  isStoryKind,
  isStoryStatus,
  parseTargetWords,
  STORY_KINDS,
  STORY_STATUSES,
  SYNOPSIS_MAX,
  TARGET_WORDS_MAX,
  TITLE_MAX,
  updateStory,
  type CastFate,
  type Story,
  type StoryDraft,
} from '../../lib/stories';
import { useEditor } from './context';
import styles from './OverviewView.module.css';

/**
 * The first view of the editor: the story itself. Rename it, say what kind
 * it is and where it stands, write the synopsis, set the length aimed for,
 * put it away or bring it back, or delete it for good (after a
 * confirmation). Only the fields that changed are sent on save. Below the
 * story, the world it is set in, the way to its notes, its pictures, then
 * its cast and the relationship map.
 */
export function OverviewView() {
  const { story, setStory, onDeleted } = useEditor();
  return (
    <>
      {story.archivedAt ? <p className={`mist ${styles.quiet}`}>{copy.story.archivedNote}</p> : null}
      <StoryForm key={story.id} story={story} onSaved={setStory} onDeleted={onDeleted} />
      <StoryWorldSection story={story} onSaved={setStory} />
      <StoryNotesSection storyId={story.id} />
      <PicturesStrip
        id="story-pictures"
        heading={art.storyPictures.heading}
        intro={art.storyPictures.intro}
        empty={art.storyPictures.empty}
        filter={{ storyId: story.id }}
        query={`story=${encodeURIComponent(story.id)}`}
      />
      <CastSection storyId={story.id} />
      <section className={`card ${styles.keep}`} aria-labelledby="keep-heading">
        <h2 id="keep-heading">{copy.story.export.heading}</h2>
        <p>{copy.story.export.text}</p>
        <Link to={`/export?story=${encodeURIComponent(story.id)}`} className="btn btn-secondary">
          <Icon name="download" size={18} />
          {copy.story.export.link}
        </Link>
      </section>
    </>
  );
}

function StoryForm({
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
  // What happens to the cast when the story goes. Keeping them is the safe choice, so it is the default.
  const [cast, setCast] = useState<CastFate>('keep');

  const set = <K extends keyof StoryDraft>(key: K, value: StoryDraft[K]) => {
    setNote(null);
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (parseTargetWords(draft.targetWords) === undefined) {
      setProblem(copy.story.targetInvalid);
      return;
    }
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
      await deleteStory(story.id, cast);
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
          <div className="field">
            <label htmlFor="target-words">{copy.story.targetLabel}</label>
            <input
              id="target-words"
              className="input"
              type="text"
              inputMode="numeric"
              value={draft.targetWords}
              maxLength={String(TARGET_WORDS_MAX).length}
              autoComplete="off"
              aria-describedby="target-words-hint"
              onChange={(event) => set('targetWords', event.target.value)}
            />
            <span id="target-words-hint" className="hint">
              {copy.story.targetHint}
            </span>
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
        <fieldset className={styles.choice}>
          <legend>{copy.story.confirm.castLegend}</legend>
          <label className={styles.option}>
            <input
              type="radio"
              name="cast"
              value="keep"
              checked={cast === 'keep'}
              disabled={busy === 'delete'}
              onChange={() => setCast('keep')}
            />
            <span>{copy.story.confirm.keepCast}</span>
          </label>
          <label className={styles.option}>
            <input
              type="radio"
              name="cast"
              value="delete"
              checked={cast === 'delete'}
              disabled={busy === 'delete'}
              onChange={() => setCast('delete')}
            />
            <span>{copy.story.confirm.deleteCast}</span>
          </label>
        </fieldset>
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
