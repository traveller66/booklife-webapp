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
  SKETCH_MAX,
  SKETCH_PROMPTS,
  TAGLINE_MAX,
  TRAITS_MAX,
  updateCharacter,
  type Character,
  type CharacterDraft,
} from '../lib/characters';
import { describeError } from '../lib/describe-error';
import { listStories, type Story } from '../lib/stories';
import { titleCase } from '../lib/text';
import { timeAgo } from '../lib/time';
import styles from './CharacterPage.module.css';

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; character: Character }
  | { state: 'missing' }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * One character's profile: name, role, the story they are in (or none, for
 * a sketch), traits, backstory, arc, notes, and the sketch's seven prompts.
 * Save sends only the fields that changed; delete asks first and goes back
 * to where the writer came from. The page answers two addresses: the
 * character's own (/characters/:characterId) and the one under their story.
 * Under a story, a character who is not in it is treated as not there, so a
 * link never lies; and a save that moves them leaves for their own address.
 */
export function CharacterPage() {
  const { id: storyParam, characterId = '' } = useParams();
  const under = storyParam ?? null;
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [shelf, setShelf] = useState<Story[]>([]);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const backTo = under ? `/stories/${under}` : '/characters';
  const backLabel = under ? copy.profile.back : copy.profile.backToAll;

  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    getCharacter(characterId)
      .then((character) => {
        if (cancelled) return;
        if (under && character.storyId !== under) setLoaded({ state: 'missing' });
        else setLoaded({ state: 'ready', character });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (isUnreachable(error)) setLoaded({ state: 'unreachable' });
        else if (error instanceof ApiError && error.kind === 'not_found') setLoaded({ state: 'missing' });
        else setLoaded({ state: 'failed', message: describeError(error) });
      });
    // The shelf, for the story picker. If it cannot be read the picker still offers "none" and the current story.
    listStories()
      .then((stories) => {
        if (!cancelled) setShelf(stories);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [under, characterId, attempt]);

  const saved = (character: Character) => {
    setLoaded({ state: 'ready', character });
    // Moved out of the story in the address: carry on at the character's own address.
    if (under && character.storyId !== under) void navigate(`/characters/${character.id}`, { replace: true });
  };

  return (
    <article className={`container ${styles.page}`}>
      <Link to={backTo} className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        {backLabel}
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
          <Link to={backTo} className="btn btn-primary">
            <Icon name="arrowLeft" size={18} />
            {backLabel}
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
            shelf={shelf}
            onSaved={saved}
            onDeleted={() => navigate(backTo)}
          />
          {loaded.character.storyId ? (
            <>
              <RelationshipsSection storyId={loaded.character.storyId} characterId={loaded.character.id} />
              <PicturesStrip
                id="character-pictures"
                heading={art.characterPictures.heading}
                intro={art.characterPictures.intro}
                empty={art.characterPictures.empty}
                filter={{ characterId: loaded.character.id }}
                query={`story=${encodeURIComponent(loaded.character.storyId)}&character=${encodeURIComponent(loaded.character.id)}`}
              />
            </>
          ) : null}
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

/** The sketch's six longer prompts, with their words from the content. */
const PROMPTS = SKETCH_PROMPTS.map((key) => ({
  key,
  label: copy.profile.sketch[`${key}Label`],
  hint: copy.profile.sketch[`${key}Hint`],
}));

function CharacterEditor({
  character,
  shelf,
  onSaved,
  onDeleted,
}: {
  character: Character;
  shelf: Story[];
  onSaved: (character: Character) => void;
  onDeleted: () => void;
}) {
  const [draft, setDraft] = useState<CharacterDraft>(() => draftOf(character));
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const confirm = useRef<HTMLDialogElement>(null);

  // The character's story may be put away, and so missing from the shelf's list; it stays a choice.
  const choices = shelf.map((s) => ({ id: s.id, title: s.title }));
  if (character.storyId && !shelf.some((s) => s.id === character.storyId))
    choices.push({ id: character.storyId, title: character.storyTitle ?? '…' });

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
        {character.tagline ? <p className={styles.tagline}>{character.tagline}</p> : null}
        <p className={styles.meta}>
          <span className={`pill ${character.role === 'protagonist' ? '' : 'pill--blue'}`}>
            {characterRoles[character.role]}
          </span>
          {character.storyId ? (
            <span className={styles.where}>
              {copy.profile.inStory}{' '}
              <Link to={`/stories/${encodeURIComponent(character.storyId)}`}>
                {titleCase(character.storyTitle ?? '…')}
              </Link>
            </span>
          ) : (
            <span className={styles.where}>{copy.profile.isSketch}</span>
          )}
          <time dateTime={character.updatedAt} className={styles.edited}>
            Edited {timeAgo(character.updatedAt)}
          </time>
          <Link to={`/export?character=${encodeURIComponent(character.id)}`} className={styles.exportLink}>
            <Icon name="download" size={16} />
            {copy.profile.export}
          </Link>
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
        <div className="field">
          <label htmlFor="story">{copy.profile.storyLabel}</label>
          <select
            id="story"
            className="input"
            value={draft.storyId}
            aria-describedby="story-hint"
            onChange={(event) => set('storyId', event.target.value)}
          >
            <option value="">{copy.profile.noStory}</option>
            {choices.map((story) => (
              <option key={story.id} value={story.id}>
                {titleCase(story.title)}
              </option>
            ))}
          </select>
          <span id="story-hint" className="hint">
            {copy.profile.storyHint}
          </span>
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

        <fieldset className={styles.sketch}>
          <legend className={styles.sketchHeading}>{copy.profile.sketch.heading}</legend>
          <p className={styles.sketchIntro}>{copy.profile.sketch.intro}</p>
          <div className="field">
            <label htmlFor="tagline">{copy.profile.sketch.taglineLabel}</label>
            <input
              id="tagline"
              className="input"
              type="text"
              value={draft.tagline}
              maxLength={TAGLINE_MAX}
              autoComplete="off"
              aria-describedby="tagline-hint"
              onChange={(event) => set('tagline', event.target.value)}
            />
            <span id="tagline-hint" className="hint">
              {copy.profile.sketch.taglineHint}
            </span>
          </div>
          {PROMPTS.map(({ key, label, hint }) => (
            <div className="field" key={key}>
              <label htmlFor={key}>{label}</label>
              <textarea
                id={key}
                className={`input ${styles.prompt}`}
                value={draft[key]}
                maxLength={SKETCH_MAX}
                aria-describedby={`${key}-hint`}
                onChange={(event) => set(key, event.target.value)}
              />
              <span id={`${key}-hint`} className="hint">
                {hint}
              </span>
            </div>
          ))}
        </fieldset>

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
