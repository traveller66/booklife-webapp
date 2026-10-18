import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { BackendNotice } from '../components/BackendNotice';
import { Icon } from '../components/Icon';
import { characterRoles, characters as copy, findTool, site } from '../content/site';
import { isUnreachable } from '../lib/api';
import {
  groupByStory,
  listAllCharacters,
  NAME_MAX,
  startCharacter,
  TAGLINE_MAX,
  type Character,
  type CharacterSummary,
  type StoryCast,
} from '../lib/characters';
import { describeError } from '../lib/describe-error';
import { titleCase } from '../lib/text';
import styles from './CharactersPage.module.css';

type Everyone =
  | { state: 'loading' }
  | { state: 'ready'; characters: CharacterSummary[] }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * Characters, from the Workshop menu: everyone the writer has made, in one
 * place. The sketches come first (character ideas with no story yet, and a
 * form to start one), then each story's cast under the story's title. Every
 * name opens the profile at the character's own address.
 */
export function CharactersPage() {
  const tool = findTool('characters');
  const [everyone, setEveryone] = useState<Everyone>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setEveryone({ state: 'loading' });
    listAllCharacters()
      .then((characters) => {
        if (!cancelled) setEveryone({ state: 'ready', characters });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (isUnreachable(error)) setEveryone({ state: 'unreachable' });
        else setEveryone({ state: 'failed', message: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const started = (character: Character) =>
    setEveryone((current) =>
      current.state === 'ready'
        ? {
            ...current,
            characters: [
              ...current.characters,
              {
                id: character.id,
                storyId: character.storyId,
                storyTitle: character.storyTitle,
                storyArchived: false,
                name: character.name,
                role: character.role,
                tagline: character.tagline,
                createdAt: character.createdAt,
                updatedAt: character.updatedAt,
              },
            ],
          }
        : current,
    );

  const grouped = everyone.state === 'ready' ? groupByStory(everyone.characters) : null;

  return (
    <article className={`container ${styles.page}`}>
      <Link to="/#tools" className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        The workshop
      </Link>

      <header className={`mist ${styles.head}`}>
        <span className={styles.icon}>
          <Icon name={tool?.icon ?? 'people'} size={34} />
        </span>
        <div>
          <span className="eyebrow">{copy.eyebrow}</span>
          <h1>{copy.all.heading}</h1>
          <p className={styles.intro}>{copy.all.intro}</p>
        </div>
      </header>

      {everyone.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.all.loading}
        </p>
      ) : null}
      {everyone.state === 'unreachable' ? <BackendNotice onRetry={retry} autoRetry={attempt === 0} /> : null}
      {everyone.state === 'failed' ? (
        <p className="alert" role="alert">
          {everyone.message}
        </p>
      ) : null}

      {grouped ? (
        <>
          <section className={styles.block} aria-labelledby="sketches-heading">
            <header className={`mist ${styles.blockHead}`}>
              <h2 id="sketches-heading">{copy.all.sketchesHeading}</h2>
              <p className={styles.blockIntro}>{copy.all.sketchesIntro}</p>
            </header>
            {grouped.sketches.length === 0 ? (
              <p className={`mist ${styles.quiet}`}>{copy.all.sketchesEmpty}</p>
            ) : (
              <ul className={styles.grid} aria-label={copy.all.sketchesHeading}>
                {grouped.sketches.map((character) => (
                  <CharacterCard key={character.id} character={character} />
                ))}
              </ul>
            )}
            <StartSketchForm onStarted={started} />
          </section>

          <section className={styles.block} aria-labelledby="stories-heading">
            <header className={`mist ${styles.blockHead}`}>
              <h2 id="stories-heading">{copy.all.storiesHeading}</h2>
              <p className={styles.blockIntro}>{copy.all.storiesIntro}</p>
            </header>
            {grouped.stories.length === 0 ? (
              <div className={`mist ${styles.empty}`}>
                <p className={styles.quiet}>{copy.all.storiesEmpty}</p>
                <Link to="/stories" className="btn btn-secondary">
                  <Icon name="book" size={18} />
                  The shelf
                </Link>
              </div>
            ) : (
              grouped.stories.map((cast) => <StoryCastSection key={cast.id} cast={cast} />)
            )}
          </section>
        </>
      ) : null}

      <p className={`mist ${styles.promise}`}>{site.promise}</p>
    </article>
  );
}

function StoryCastSection({ cast }: { cast: StoryCast }) {
  const headingId = `cast-${cast.id}`;
  return (
    <section className={styles.story} aria-labelledby={headingId}>
      <h3 id={headingId} className={`mist ${styles.storyHead}`}>
        <Link to={`/stories/${encodeURIComponent(cast.id)}`} className={styles.storyLink}>
          {titleCase(cast.title)}
        </Link>
        {cast.archived ? <span className="pill">{copy.all.putAway}</span> : null}
      </h3>
      <ul className={styles.grid} aria-label={`${copy.all.castLabel} ${titleCase(cast.title)}`}>
        {cast.characters.map((character) => (
          <CharacterCard key={character.id} character={character} />
        ))}
      </ul>
    </section>
  );
}

/** One character: the name, the line about them, and the role; the whole card opens the profile. */
function CharacterCard({ character }: { character: CharacterSummary }) {
  return (
    <li className={`card ${styles.member}`}>
      <Link to={`/characters/${encodeURIComponent(character.id)}`} className={styles.link}>
        <span className={styles.name}>{character.name}</span>
        {character.tagline ? <span className={styles.line}>{character.tagline}</span> : null}
        <span className={styles.meta}>
          <span className={`pill ${character.role === 'protagonist' ? '' : 'pill--blue'}`}>
            {characterRoles[character.role]}
          </span>
          <Icon name="arrowRight" size={18} className={styles.arrow} />
        </span>
      </Link>
    </li>
  );
}

function StartSketchForm({ onStarted }: { onStarted: (character: Character) => void }) {
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setProblem('A character needs a name.');
      return;
    }
    setBusy(true);
    setProblem(null);
    setNote(null);
    try {
      const line = tagline.trim();
      const character = await startCharacter(line ? { name: trimmed, tagline: line } : { name: trimmed });
      setName('');
      setTagline('');
      onStarted(character);
      setNote(copy.all.start.started);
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
      aria-labelledby="start-sketch-heading"
      noValidate
    >
      <h3 id="start-sketch-heading">{copy.all.start.heading}</h3>
      <div className={styles.row}>
        <div className="field">
          <label htmlFor="sketch-name">{copy.all.start.nameLabel}</label>
          <input
            id="sketch-name"
            className="input"
            type="text"
            value={name}
            maxLength={NAME_MAX}
            autoComplete="off"
            aria-describedby="sketch-name-hint"
            aria-invalid={problem ? true : undefined}
            onChange={(event) => {
              setNote(null);
              setName(event.target.value);
            }}
          />
          <span id="sketch-name-hint" className="hint">
            {copy.all.start.nameHint}
          </span>
        </div>
        <div className="field">
          <label htmlFor="sketch-tagline">{copy.all.start.taglineLabel}</label>
          <input
            id="sketch-tagline"
            className="input"
            type="text"
            value={tagline}
            maxLength={TAGLINE_MAX}
            autoComplete="off"
            aria-describedby="sketch-tagline-hint"
            onChange={(event) => {
              setNote(null);
              setTagline(event.target.value);
            }}
          />
          <span id="sketch-tagline-hint" className="hint">
            {copy.all.start.taglineHint}
          </span>
        </div>
      </div>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <p className={styles.note} role="status">
        {note ?? ''}
      </p>
      <button type="submit" className="btn btn-primary" disabled={busy}>
        <Icon name="plus" size={18} />
        {busy ? copy.all.start.saving : copy.all.start.submit}
      </button>
    </form>
  );
}
