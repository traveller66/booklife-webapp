import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { characterRoles, characters as copy } from '../content/site';
import { isUnreachable } from '../lib/api';
import {
  CHARACTER_ROLES,
  createCharacter,
  isCharacterRole,
  listCharacters,
  NAME_MAX,
  type Character,
  type CharacterRole,
} from '../lib/characters';
import { describeError } from '../lib/describe-error';
import styles from './CastSection.module.css';
import { Icon } from './Icon';
import { RelationshipMap } from './RelationshipMap';

type Cast =
  | { state: 'loading' }
  | { state: 'ready'; characters: Character[] }
  | { state: 'failed'; message: string; retry: boolean };

/**
 * The cast of one story, on the story's page: everyone in it by name and
 * role, each a link to their profile, and a small form to add someone. The
 * story itself has already loaded when this renders, so an unreachable
 * backend here is a passing fault, shown in a sentence with a retry.
 */
export function CastSection({ storyId }: { storyId: string }) {
  const [cast, setCast] = useState<Cast>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setCast({ state: 'loading' });
    listCharacters(storyId)
      .then((characters) => {
        if (!cancelled) setCast({ state: 'ready', characters });
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setCast({ state: 'failed', message: describeError(error), retry: isUnreachable(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [storyId, attempt]);

  const added = (character: Character) =>
    setCast((current) =>
      current.state === 'ready'
        ? { ...current, characters: sortByName([...current.characters, character]) }
        : current,
    );

  return (
    <section className={styles.cast} aria-labelledby="cast-heading">
      <header className={`mist ${styles.head}`}>
        <span className="eyebrow">{copy.eyebrow}</span>
        <h2 id="cast-heading">{copy.cast.heading}</h2>
        <p className={styles.intro}>{copy.cast.intro}</p>
      </header>

      {cast.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.cast.loading}
        </p>
      ) : null}
      {cast.state === 'failed' ? (
        <div className={`alert ${styles.failed}`} role="alert">
          <p>{cast.message}</p>
          {cast.retry ? (
            <button type="button" className="btn btn-secondary" onClick={retry}>
              Try again
            </button>
          ) : null}
        </div>
      ) : null}
      {cast.state === 'ready' && cast.characters.length === 0 ? (
        <p className={`mist ${styles.quiet}`}>{copy.cast.empty}</p>
      ) : null}
      {cast.state === 'ready' && cast.characters.length > 0 ? (
        <ul className={styles.list}>
          {cast.characters.map((character) => (
            <li key={character.id} className={`card ${styles.member}`}>
              <Link to={`/stories/${storyId}/characters/${character.id}`} className={styles.link}>
                <span className={styles.name}>{character.name}</span>
                <span className={styles.meta}>
                  <span className={`pill ${character.role === 'protagonist' ? '' : 'pill--blue'}`}>
                    {characterRoles[character.role]}
                  </span>
                  <Icon name="arrowRight" size={18} className={styles.arrow} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <AddCharacterForm storyId={storyId} onAdded={added} disabled={cast.state !== 'ready'} />

      {cast.state === 'ready' ? <RelationshipMap storyId={storyId} characters={cast.characters} /> : null}
    </section>
  );
}

function sortByName(characters: Character[]): Character[] {
  return [...characters].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

function AddCharacterForm({
  storyId,
  onAdded,
  disabled,
}: {
  storyId: string;
  onAdded: (character: Character) => void;
  disabled: boolean;
}) {
  const [name, setName] = useState('');
  const [role, setRole] = useState<CharacterRole>('supporting');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setProblem('A character needs a name.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const character = await createCharacter(storyId, { name: trimmed, role });
      setName('');
      setRole('supporting');
      onAdded(character);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className={`card ${styles.form}`}
      onSubmit={submit}
      aria-labelledby="add-character-heading"
      noValidate
    >
      <h3 id="add-character-heading">{copy.cast.add.heading}</h3>
      <div className={styles.row}>
        <div className="field">
          <label htmlFor="cast-name">{copy.cast.add.nameLabel}</label>
          <input
            id="cast-name"
            className="input"
            type="text"
            value={name}
            maxLength={NAME_MAX}
            autoComplete="off"
            aria-describedby="cast-name-hint"
            aria-invalid={problem ? true : undefined}
            onChange={(event) => setName(event.target.value)}
          />
          <span id="cast-name-hint" className="hint">
            {copy.cast.add.nameHint}
          </span>
        </div>
        <div className="field">
          <label htmlFor="cast-role">{copy.cast.add.roleLabel}</label>
          <select
            id="cast-role"
            className="input"
            value={role}
            onChange={(event) => {
              if (isCharacterRole(event.target.value)) setRole(event.target.value);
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
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || disabled}>
        <Icon name="plus" size={18} />
        {busy ? copy.cast.add.saving : copy.cast.add.submit}
      </button>
    </form>
  );
}
