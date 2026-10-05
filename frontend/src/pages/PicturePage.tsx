import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { BackendNotice } from '../components/BackendNotice';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Icon } from '../components/Icon';
import { art, artKinds } from '../content/site';
import { ApiError, isUnreachable } from '../lib/api';
import {
  ALT_TEXT_MAX,
  altOf,
  ART_KINDS,
  ART_TITLE_MAX,
  deletePicture,
  diffPicture,
  draftOfPicture,
  formatBytes,
  getPicture,
  pictureSrc,
  updatePicture,
  type ArtKind,
  type PictureDetail,
  type PictureDraft,
} from '../lib/art';
import { listCharacters, type Character } from '../lib/characters';
import { describeError } from '../lib/describe-error';
import { listStories, type Story } from '../lib/stories';
import { titleCase } from '../lib/text';
import { timeAgo } from '../lib/time';
import styles from './PicturePage.module.css';

const copy = art.picture;
const fields = art.upload;

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; picture: PictureDetail }
  | { state: 'missing' }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * One picture: shown whole, with its title, description, kind, story and
 * character all editable, what it measures, and where else it appears.
 * Save sends only what changed; delete asks first, then returns to Art Grab.
 */
export function PicturePage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [stories, setStories] = useState<Story[]>([]);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    getPicture(id)
      .then((picture) => {
        if (!cancelled) setLoaded({ state: 'ready', picture });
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
      <Link to="/art" className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        {copy.back}
      </Link>

      {loaded.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.loading}
        </p>
      ) : null}
      {loaded.state === 'unreachable' ? <BackendNotice onRetry={retry} autoRetry={attempt === 0} /> : null}
      {loaded.state === 'missing' ? (
        <section className={`mist ${styles.missing}`}>
          <span className="eyebrow">{art.eyebrow}</span>
          <h1>{copy.notFound}</h1>
          <Link to="/art" className="btn btn-primary">
            <Icon name="arrowLeft" size={18} />
            {copy.back}
          </Link>
        </section>
      ) : null}
      {loaded.state === 'failed' ? (
        <p className="alert" role="alert">
          {loaded.message}
        </p>
      ) : null}
      {loaded.state === 'ready' ? (
        <PictureEditor
          key={loaded.picture.id}
          picture={loaded.picture}
          stories={stories}
          onSaved={(picture) => setLoaded({ state: 'ready', picture })}
          onDeleted={() => navigate('/art')}
        />
      ) : null}
    </article>
  );
}

function PictureEditor({
  picture,
  stories,
  onSaved,
  onDeleted,
}: {
  picture: PictureDetail;
  stories: Story[];
  onSaved: (picture: PictureDetail) => void;
  onDeleted: () => void;
}) {
  const [draft, setDraft] = useState<PictureDraft>(() => draftOfPicture(picture));
  const [cast, setCast] = useState<Character[]>([]);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The picture's story may be put away, and so missing from the shelf's list; it stays a choice.
  const shelf = stories.map((s) => ({ id: s.id, title: s.title }));
  const choices =
    picture.storyId && !stories.some((s) => s.id === picture.storyId)
      ? [...shelf, { id: picture.storyId, title: picture.storyTitle ?? '…' }]
      : shelf;

  useEffect(() => {
    let cancelled = false;
    if (!draft.storyId) {
      setCast([]);
      return;
    }
    listCharacters(draft.storyId)
      .then((list) => {
        if (!cancelled) setCast(list);
      })
      .catch(() => {
        if (!cancelled) setCast([]);
      });
    return () => {
      cancelled = true;
    };
  }, [draft.storyId]);

  const set = <K extends keyof PictureDraft>(key: K, value: PictureDraft[K]) => {
    setMessage(null);
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!/\S/.test(draft.title)) {
      setProblem('A picture needs a title.');
      return;
    }
    const patch = diffPicture(picture, draft);
    if (Object.keys(patch).length === 0) {
      setMessage(copy.nothingToSave);
      return;
    }
    setBusy('save');
    setProblem(null);
    setMessage(null);
    try {
      const result = await updatePicture(picture.id, patch);
      onSaved(result);
      setDraft(draftOfPicture(result));
      setMessage(copy.saved);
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
      await deletePicture(picture.id);
      setConfirming(false);
      onDeleted();
    } catch (error) {
      setConfirming(false);
      setProblem(describeError(error));
      setBusy(null);
    }
  };

  const shown = picture.storyId !== null || picture.characterId !== null || picture.worldEntries.length > 0;

  return (
    <>
      <header className={`mist ${styles.head}`}>
        <span className="eyebrow">{artKinds[picture.kind]}</span>
        <h1>{titleCase(picture.title)}</h1>
        <p className={styles.meta}>
          <time dateTime={picture.createdAt}>
            {copy.added} {timeAgo(picture.createdAt)}
          </time>
        </p>
      </header>

      <figure className={`card ${styles.figure}`}>
        <img
          src={pictureSrc(picture.id)}
          alt={altOf(picture)}
          width={picture.width}
          height={picture.height}
          className={styles.image}
        />
        <figcaption className={styles.caption}>
          <span>
            {copy.size}: {picture.width.toLocaleString('en-US')} × {picture.height.toLocaleString('en-US')}{' '}
            {copy.pixels}
          </span>
          <span>
            {copy.file}: {formatBytes(picture.byteSize)}
          </span>
          <a href={pictureSrc(picture.id)} target="_blank" rel="noopener noreferrer">
            {copy.openFull}
          </a>
        </figcaption>
      </figure>

      <form className={`card ${styles.form}`} onSubmit={save} noValidate aria-label="Edit the picture">
        <div className={styles.row}>
          <div className="field">
            <label htmlFor="picture-title">{fields.titleLabel}</label>
            <input
              id="picture-title"
              className="input"
              type="text"
              value={draft.title}
              maxLength={ART_TITLE_MAX}
              autoComplete="off"
              onChange={(event) => set('title', event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="picture-kind">{fields.kindLabel}</label>
            <select
              id="picture-kind"
              className="input"
              value={draft.kind}
              onChange={(event) => set('kind', event.target.value as ArtKind)}
            >
              {ART_KINDS.map((k) => (
                <option key={k} value={k}>
                  {artKinds[k]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="picture-alt">{fields.altLabel}</label>
          <textarea
            id="picture-alt"
            className={`input ${styles.alt}`}
            value={draft.altText}
            maxLength={ALT_TEXT_MAX}
            aria-describedby="picture-alt-hint"
            onChange={(event) => set('altText', event.target.value)}
          />
          <span id="picture-alt-hint" className="hint">
            {fields.altHint}
          </span>
        </div>
        <div className={styles.row}>
          <div className="field">
            <label htmlFor="picture-story">{fields.storyLabel}</label>
            <select
              id="picture-story"
              className="input"
              value={draft.storyId}
              onChange={(event) => {
                setMessage(null);
                setDraft((current) => ({ ...current, storyId: event.target.value, characterId: '' }));
              }}
            >
              <option value="">{fields.noStory}</option>
              {choices.map((story) => (
                <option key={story.id} value={story.id}>
                  {titleCase(story.title)}
                </option>
              ))}
            </select>
          </div>
          {draft.storyId && cast.length > 0 ? (
            <div className="field">
              <label htmlFor="picture-character">{fields.characterLabel}</label>
              <select
                id="picture-character"
                className="input"
                value={cast.some((c) => c.id === draft.characterId) ? draft.characterId : ''}
                onChange={(event) => set('characterId', event.target.value)}
              >
                <option value="">{fields.noCharacter}</option>
                {cast.map((character) => (
                  <option key={character.id} value={character.id}>
                    {character.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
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
            {busy === 'save' ? copy.saving : copy.save}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy !== null}
            onClick={() => setConfirming(true)}
          >
            <Icon name="trash" size={18} />
            {copy.delete}
          </button>
        </div>
      </form>

      <section className={styles.used} aria-labelledby="used-heading">
        <h2 id="used-heading" className="mist">
          {copy.usedHeading}
        </h2>
        {shown ? (
          <ul className={`card ${styles.links}`}>
            {picture.storyId && picture.storyTitle ? (
              <li>
                {copy.storyIs}{' '}
                <Link to={`/stories/${encodeURIComponent(picture.storyId)}`}>
                  {titleCase(picture.storyTitle)}
                </Link>
              </li>
            ) : null}
            {picture.storyId && picture.characterId && picture.characterName ? (
              <li>
                {copy.characterIs}{' '}
                <Link
                  to={`/stories/${encodeURIComponent(picture.storyId)}/characters/${encodeURIComponent(picture.characterId)}`}
                >
                  {picture.characterName}
                </Link>
              </li>
            ) : null}
            {picture.worldEntries.map((entry) => (
              <li key={entry.id}>
                {copy.entryIs}{' '}
                <Link
                  to={`/worlds/${encodeURIComponent(entry.worldId)}/entries/${encodeURIComponent(entry.id)}`}
                >
                  {titleCase(entry.name)}
                </Link>{' '}
                <span className={styles.world}>({titleCase(entry.worldName)})</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={`mist ${styles.quiet}`}>{copy.usedEmpty}</p>
        )}
      </section>

      <ConfirmDialog
        open={confirming}
        words={copy.confirm}
        busy={busy === 'delete'}
        onCancel={() => setConfirming(false)}
        onConfirm={remove}
      />
    </>
  );
}
