import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { relationshipKinds, relationships as copy } from '../content/site';
import { isUnreachable } from '../lib/api';
import { listCharacters, type Character } from '../lib/characters';
import { describeError } from '../lib/describe-error';
import {
  createRelationship,
  deleteRelationship,
  isRelationshipKind,
  listRelationships,
  NOTE_MAX,
  otherSide,
  RELATIONSHIP_KINDS,
  tiesOf,
  updateRelationship,
  type Relationship,
  type RelationshipKind,
} from '../lib/relationships';
import { Icon } from './Icon';
import styles from './RelationshipsSection.module.css';

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; cast: Character[]; relationships: Relationship[] }
  | { state: 'failed'; message: string; retry: boolean };

/**
 * On a profile: everyone this character is tied to, each tie's kind and note
 * editable in place and removable, and a form to tie them to someone else in
 * the cast. Reads the story's cast (for the "with" list) and all of its
 * relationships, then shows the ones that name this character.
 */
export function RelationshipsSection({ storyId, characterId }: { storyId: string; characterId: string }) {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    Promise.all([listCharacters(storyId), listRelationships(storyId)])
      .then(([cast, relationships]) => {
        if (!cancelled) setLoaded({ state: 'ready', cast, relationships });
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setLoaded({ state: 'failed', message: describeError(error), retry: isUnreachable(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [storyId, characterId, attempt]);

  const replace = (next: (relationships: Relationship[]) => Relationship[]) =>
    setLoaded((current) =>
      current.state === 'ready' ? { ...current, relationships: next(current.relationships) } : current,
    );

  return (
    <section className={styles.ties} aria-labelledby="ties-heading">
      <header className={`mist ${styles.head}`}>
        <h2 id="ties-heading">{copy.profile.heading}</h2>
        <p className={styles.intro}>{copy.profile.intro}</p>
      </header>

      {loaded.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.profile.loading}
        </p>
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
        <Ties
          storyId={storyId}
          characterId={characterId}
          cast={loaded.cast}
          relationships={loaded.relationships}
          onChanged={replace}
        />
      ) : null}
    </section>
  );
}

function Ties({
  storyId,
  characterId,
  cast,
  relationships,
  onChanged,
}: {
  storyId: string;
  characterId: string;
  cast: Character[];
  relationships: Relationship[];
  onChanged: (next: (relationships: Relationship[]) => Relationship[]) => void;
}) {
  const mine = tiesOf(relationships, characterId);
  const tied = new Set(mine.map((tie) => otherSide(tie, characterId).id));
  const candidates = cast.filter((member) => member.id !== characterId && !tied.has(member.id));
  return (
    <>
      {mine.length === 0 ? <p className={`mist ${styles.quiet}`}>{copy.profile.empty}</p> : null}
      {mine.length > 0 ? (
        <ul className={styles.list}>
          {mine.map((tie) => (
            <TieRow
              key={tie.id}
              tie={tie}
              other={otherSide(tie, characterId)}
              storyId={storyId}
              onSaved={(saved) => onChanged((all) => all.map((r) => (r.id === saved.id ? saved : r)))}
              onRemoved={() => onChanged((all) => all.filter((r) => r.id !== tie.id))}
            />
          ))}
        </ul>
      ) : null}
      {cast.length < 2 ? <p className={`mist ${styles.quiet}`}>{copy.profile.alone}</p> : null}
      {cast.length >= 2 && candidates.length === 0 ? (
        <p className={`mist ${styles.quiet}`}>{copy.profile.everyone}</p>
      ) : null}
      {candidates.length > 0 ? (
        <AddTieForm
          storyId={storyId}
          characterId={characterId}
          candidates={candidates}
          onAdded={(made) => onChanged((all) => [...all, made])}
        />
      ) : null}
    </>
  );
}

function TieRow({
  tie,
  other,
  storyId,
  onSaved,
  onRemoved,
}: {
  tie: Relationship;
  other: { id: string; name: string };
  storyId: string;
  onSaved: (saved: Relationship) => void;
  onRemoved: () => void;
}) {
  const [kind, setKind] = useState<RelationshipKind>(tie.kind);
  const [note, setNote] = useState(tie.note);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const changed = kind !== tie.kind || note !== tie.note;

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!changed) return;
    setBusy('save');
    setProblem(null);
    try {
      const patch = { ...(kind !== tie.kind ? { kind } : {}), ...(note !== tie.note ? { note } : {}) };
      onSaved(await updateRelationship(tie.id, patch));
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy('remove');
    setProblem(null);
    try {
      await deleteRelationship(tie.id);
      onRemoved();
    } catch (error) {
      setProblem(describeError(error));
      setBusy(null);
    }
  };

  return (
    <li className={`card ${styles.tie}`}>
      <form onSubmit={save} noValidate aria-label={`${copy.profile.tieWith} ${other.name}`}>
        <Link to={`/stories/${storyId}/characters/${other.id}`} className={styles.name}>
          {other.name}
        </Link>
        <div className={styles.fields}>
          <div className="field">
            <label htmlFor={`kind-${tie.id}`}>{copy.profile.kindLabel}</label>
            <select
              id={`kind-${tie.id}`}
              className="input"
              value={kind}
              onChange={(event) => {
                if (isRelationshipKind(event.target.value)) setKind(event.target.value);
              }}
            >
              {RELATIONSHIP_KINDS.map((value) => (
                <option key={value} value={value}>
                  {relationshipKinds[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`note-${tie.id}`}>{copy.profile.noteLabel}</label>
            <input
              id={`note-${tie.id}`}
              className="input"
              type="text"
              value={note}
              maxLength={NOTE_MAX}
              autoComplete="off"
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
        </div>
        {problem ? (
          <p className="alert" role="alert">
            {problem}
          </p>
        ) : null}
        <div className={styles.actions}>
          <button type="submit" className="btn btn-primary" disabled={!changed || busy !== null}>
            <Icon name="check" size={18} />
            {busy === 'save' ? copy.profile.saving : copy.profile.save}
          </button>
          <button type="button" className="btn btn-danger" disabled={busy !== null} onClick={remove}>
            <Icon name="trash" size={18} />
            {busy === 'remove' ? copy.profile.removing : copy.profile.remove}
          </button>
        </div>
      </form>
    </li>
  );
}

function AddTieForm({
  storyId,
  characterId,
  candidates,
  onAdded,
}: {
  storyId: string;
  characterId: string;
  candidates: Character[];
  onAdded: (made: Relationship) => void;
}) {
  const [withId, setWithId] = useState(candidates[0]?.id ?? '');
  const [kind, setKind] = useState<RelationshipKind>('friend');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The list shrinks as ties are added; keep the choice on someone still in it.
  const chosen = candidates.some((c) => c.id === withId) ? withId : (candidates[0]?.id ?? '');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!chosen) return;
    setBusy(true);
    setProblem(null);
    try {
      const made = await createRelationship(storyId, {
        characterA: characterId,
        characterB: chosen,
        kind,
        note,
      });
      setNote('');
      onAdded(made);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={`card ${styles.form}`} onSubmit={submit} aria-labelledby="add-tie-heading" noValidate>
      <h3 id="add-tie-heading">{copy.profile.add.heading}</h3>
      <div className={styles.fields}>
        <div className="field">
          <label htmlFor="tie-with">{copy.profile.add.withLabel}</label>
          <select
            id="tie-with"
            className="input"
            value={chosen}
            onChange={(event) => setWithId(event.target.value)}
          >
            {candidates.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="tie-kind">{copy.profile.kindLabel}</label>
          <select
            id="tie-kind"
            className="input"
            value={kind}
            onChange={(event) => {
              if (isRelationshipKind(event.target.value)) setKind(event.target.value);
            }}
          >
            {RELATIONSHIP_KINDS.map((value) => (
              <option key={value} value={value}>
                {relationshipKinds[value]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="tie-note">{copy.profile.noteLabel}</label>
        <input
          id="tie-note"
          className="input"
          type="text"
          value={note}
          maxLength={NOTE_MAX}
          autoComplete="off"
          aria-describedby="tie-note-hint"
          onChange={(event) => setNote(event.target.value)}
        />
        <span id="tie-note-hint" className="hint">
          {copy.profile.add.noteHint}
        </span>
      </div>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !chosen}>
        <Icon name="plus" size={18} />
        {busy ? copy.profile.add.saving : copy.profile.add.submit}
      </button>
    </form>
  );
}
