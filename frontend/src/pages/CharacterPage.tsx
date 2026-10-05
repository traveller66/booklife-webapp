import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { BackendNotice } from '../components/BackendNotice';
import { Icon } from '../components/Icon';
import { PicturesStrip } from '../components/PicturesStrip';
import { RelationshipsSection } from '../components/RelationshipsSection';
import { art, characterRoles, characters as copy } from '../content/site';
import { ApiError, isUnreachable } from '../lib/api';
import {
  ARC_MAX,
  BACKSTORY_MAX,
  CHARACTER_ROLES,
  deleteCharacter,
  diffCharacter,
  draftOf,
  getCharacter,
  isCharacterRole,
  NAME_MAX,
  NOTES_MAX,
  TRAITS_MAX,
  updateCharacter,
  type Character,
  type CharacterDraft,
} from '../lib/characters';
import { describeError } from '../lib/describe-error';
import { timeAgo } from '../lib/time';
import styles from './CharacterPage.module.css';

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; character: Character }
  | { state: 'missing' }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * One character's profile: name, role, traits, backstory, arc and notes.
 * Save sends only the fields that changed; delete asks first and goes back
 * to the story. The address carries the story too, and a character reached
 * under the wrong story is treated as not there, so a link never lies.
 */
export function CharacterPage() {
  const { id: storyId = '', characterId = '' } = useParams();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const storyPath = `/stories/${storyId}`;

  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    getCharacter(characterId)
      .then((character) => {
        if (cancelled) return;
        if (character.storyId !== storyId) setLoaded({ state: 'missing' });
        else setLoaded({ state: 'ready', character });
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
  }, [storyId, characterId, attempt]);

  return (
    <article className={`container ${styles.page}`}>
      <Link to={storyPath} className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        {copy.profile.back}
      </Link>

      {loaded.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.profile.loading}
        </p>
      ) : null}
      {loaded.state === 'unreachable' ? <BackendNotice onRetry={retry} autoRetry={attempt === 0} /> : null}
      {loaded.state === 'missing' ? (
        <section className={`mist ${styles.missing}`}>
          <span className="eyebrow">{copy.eyebrow}</span>
          <h1>{copy.profile.notFound}</h1>
          <Link to={storyPath} className="btn btn-primary">
            <Icon name="arrowLeft" size={18} />
            {copy.profile.back}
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
          <CharacterEditor
            key={loaded.character.id}
            character={loaded.character}
            onSaved={(character) => setLoaded({ state: 'ready', character })}
            onDeleted={() => navigate(storyPath)}
          />
          <RelationshipsSection storyId={storyId} characterId={loaded.character.id} />
          <PicturesStrip
            id="character-pictures"
            heading={art.characterPictures.heading}
            intro={art.characterPictures.intro}
            empty={art.characterPictures.empty}
            filter={{ characterId: loaded.character.id }}
            query={`story=${encodeURIComponent(storyId)}&character=${encodeURIComponent(loaded.character.id)}`}
          />
        </>
      ) : null}
    </article>
  );
}

const TEXTS = [
  { key: 'traits', label: copy.profile.traitsLabel, hint: copy.profile.traitsHint, max: TRAITS_MAX },
  {
    key: 'backstory',
    label: copy.profile.backstoryLabel,
    hint: copy.profile.backstoryHint,
    max: BACKSTORY_MAX,
  },
  { key: 'arc', label: copy.profile.arcLabel, hint: copy.profile.arcHint, max: ARC_MAX },
  { key: 'notes', label: copy.profile.notesLabel, hint: copy.profile.notesHint, max: NOTES_MAX },
] as const;

function CharacterEditor({
  character,
  onSaved,
  onDeleted,
}: {
  character: Character;
  onSaved: (character: Character) => void;
  onDeleted: () => void;
}) {
  const [draft, setDraft] = useState<CharacterDraft>(() => draftOf(character));
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const confirm = useRef<HTMLDialogElement>(null);

  const set = <K extends keyof CharacterDraft>(key: K, value: CharacterDraft[K]) => {
    setNote(null);
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const patch = diffCharacter(character, draft);
    if (Object.keys(patch).length === 0) {
      setNote(copy.profile.nothingToSave);
      return;
    }
    if (patch.name === '') {
      setProblem('A character needs a name.');
      return;
    }
    setBusy('save');
    setProblem(null);
    setNote(null);
    try {
      const saved = await updateCharacter(character.id, patch);
      onSaved(saved);
      setDraft(draftOf(saved));
      setNote(copy.profile.saved);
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
      await deleteCharacter(character.id);
      confirm.current?.close();
      onDeleted();
    } catch (error) {
      confirm.current?.close();
      setProblem(describeError(error));
      setBusy(null);
    }
  };

  return (
    <>
      <header className={`mist ${styles.head}`}>
        <span className="eyebrow">{copy.eyebrow}</span>
        <h1>{character.name}</h1>
        <p className={styles.meta}>
          <span className={`pill ${character.role === 'protagonist' ? '' : 'pill--blue'}`}>
            {characterRoles[character.role]}
          </span>
          <time dateTime={character.updatedAt} className={styles.edited}>
            Edited {timeAgo(character.updatedAt)}
          </time>
        </p>
      </header>

      <form className={`card ${styles.form}`} onSubmit={save} noValidate aria-label="Edit the character">
        <div className={styles.row}>
          <div className="field">
            <label htmlFor="name">{copy.profile.nameLabel}</label>
            <input
              id="name"
              className="input"
              type="text"
              value={draft.name}
              maxLength={NAME_MAX}
              autoComplete="off"
              aria-invalid={problem ? true : undefined}
              onChange={(event) => set('name', event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="role">{copy.profile.roleLabel}</label>
            <select
              id="role"
              className="input"
              value={draft.role}
              onChange={(event) => {
                if (isCharacterRole(event.target.value)) set('role', event.target.value);
              }}
            >
              {CHARACTER_ROLES.map((value) => (
                <option key={value} value={value}>
                  {characterRoles[value]}
                </option>
              ))}
            </select>
          </div>
        </div>
        {TEXTS.map(({ key, label, hint, max }) => (
          <div className="field" key={key}>
            <label htmlFor={key}>{label}</label>
            <textarea
              id={key}
              className="input"
              value={draft[key]}
              maxLength={max}
              aria-describedby={`${key}-hint`}
              onChange={(event) => set(key, event.target.value)}
            />
            <span id={`${key}-hint`} className="hint">
              {hint}
            </span>
          </div>
        ))}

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
            {busy === 'save' ? copy.profile.saving : copy.profile.save}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy !== null}
            onClick={() => confirm.current?.showModal()}
          >
            <Icon name="trash" size={18} />
            {copy.profile.delete}
          </button>
        </div>
      </form>

      <dialog ref={confirm} className={styles.confirm} aria-labelledby="confirm-heading">
        <h2 id="confirm-heading">{copy.profile.confirm.heading}</h2>
        <p>{copy.profile.confirm.text}</p>
        <div className={styles.actions}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => confirm.current?.close()}
            disabled={busy === 'delete'}
          >
            {copy.profile.confirm.cancel}
          </button>
          <button type="button" className="btn btn-danger" onClick={remove} disabled={busy === 'delete'}>
            <Icon name="trash" size={18} />
            {busy === 'delete' ? copy.profile.confirm.deleting : copy.profile.confirm.confirm}
          </button>
        </div>
      </dialog>
    </>
  );
}
