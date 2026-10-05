import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { BackendNotice } from '../components/BackendNotice';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EntryPictureSection } from '../components/EntryPictureSection';
import { Icon } from '../components/Icon';
import { ParentSelect } from '../components/WorldEntriesSection';
import { entryKinds, worlds as copy } from '../content/site';
import { ApiError, isUnreachable } from '../lib/api';
import { describeError } from '../lib/describe-error';
import { titleCase } from '../lib/text';
import { timeAgo } from '../lib/time';
import {
  deleteEntry,
  diffEntry,
  draftOfEntry,
  ENTRY_BODY_MAX,
  ENTRY_KINDS,
  ENTRY_NAME_MAX,
  ENTRY_SUMMARY_MAX,
  getEntry,
  isEntryKind,
  listEntries,
  updateEntry,
  type Entry,
  type EntryDraft,
  type EntrySummary,
} from '../lib/world-entries';
import { pathTo, possibleParents } from '../lib/world-tree';
import { getWorld, type World } from '../lib/worlds';
import styles from './EntryPage.module.css';

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; world: World; entry: Entry; entries: EntrySummary[] }
  | { state: 'missing' }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * One entry in a world: where it sits, what it is, its summary and notes,
 * and what is inside it. Save sends only what changed; a move offers only
 * the places the database would accept. The address carries the world too,
 * and an entry reached under the wrong world is treated as not there.
 */
export function EntryPage() {
  const { id: worldId = '', entryId = '' } = useParams();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const worldPath = `/worlds/${worldId}`;

  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    Promise.all([getEntry(entryId), getWorld(worldId), listEntries(worldId)])
      .then(([entry, { world }, entries]) => {
        if (cancelled) return;
        if (entry.worldId !== worldId) setLoaded({ state: 'missing' });
        else setLoaded({ state: 'ready', world, entry, entries });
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
  }, [worldId, entryId, attempt]);

  const saved = (entry: Entry) =>
    setLoaded((current) => {
      if (current.state !== 'ready') return current;
      const { body, ...summary } = entry;
      void body;
      return { ...current, entry, entries: current.entries.map((e) => (e.id === entry.id ? summary : e)) };
    });

  const back = loaded.state === 'ready' ? titleCase(loaded.world.name) : copy.entry.back;

  return (
    <article className={`container ${styles.page}`}>
      <Link to={worldPath} className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        {back}
      </Link>

      {loaded.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.entry.loading}
        </p>
      ) : null}
      {loaded.state === 'unreachable' ? <BackendNotice onRetry={retry} autoRetry={attempt === 0} /> : null}
      {loaded.state === 'missing' ? (
        <section className={`mist ${styles.missing}`}>
          <span className="eyebrow">{copy.eyebrow}</span>
          <h1>{copy.entry.notFound}</h1>
          <Link to={worldPath} className="btn btn-primary">
            <Icon name="arrowLeft" size={18} />
            {copy.entry.back}
          </Link>
        </section>
      ) : null}
      {loaded.state === 'failed' ? (
        <p className="alert" role="alert">
          {loaded.message}
        </p>
      ) : null}
      {loaded.state === 'ready' ? (
        <EntryEditor
          key={loaded.entry.id}
          worldId={worldId}
          entry={loaded.entry}
          entries={loaded.entries}
          onSaved={saved}
          onDeleted={() => navigate(worldPath)}
        />
      ) : null}
    </article>
  );
}

function EntryEditor({
  worldId,
  entry,
  entries,
  onSaved,
  onDeleted,
}: {
  worldId: string;
  entry: Entry;
  entries: EntrySummary[];
  onSaved: (entry: Entry) => void;
  onDeleted: () => void;
}) {
  const [draft, setDraft] = useState<EntryDraft>(() => draftOfEntry(entry));
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const path = useMemo(() => pathTo(entries, entry.id), [entries, entry.id]);
  const parents = useMemo(() => possibleParents(entries, entry.id), [entries, entry.id]);
  const inside = useMemo(
    () =>
      entries
        .filter((e) => e.parentId === entry.id)
        .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    [entries, entry.id],
  );
  const to = (id: string) => `/worlds/${worldId}/entries/${id}`;

  const set = <K extends keyof EntryDraft>(key: K, value: EntryDraft[K]) => {
    setNote(null);
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const patch = diffEntry(entry, draft);
    if (Object.keys(patch).length === 0) {
      setNote(copy.entry.nothingToSave);
      return;
    }
    if (patch.name === '') {
      setProblem('An entry needs a name.');
      return;
    }
    setBusy('save');
    setProblem(null);
    setNote(null);
    try {
      const result = await updateEntry(entry.id, patch);
      onSaved(result);
      setDraft(draftOfEntry(result));
      setNote(copy.entry.saved);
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
      await deleteEntry(entry.id);
      setConfirming(false);
      onDeleted();
    } catch (error) {
      setConfirming(false);
      setProblem(describeError(error));
      setBusy(null);
    }
  };

  return (
    <>
      <header className={`mist ${styles.head}`}>
        <span className="eyebrow">{entryKinds[entry.kind]}</span>
        <h1>{titleCase(entry.name)}</h1>
        {path.length > 0 ? (
          <nav aria-label={copy.entry.pathLabel} className={styles.path}>
            <span>{copy.entry.path}</span>
            <ol>
              {path.map((step) => (
                <li key={step.id}>
                  <Link to={to(step.id)}>{titleCase(step.name)}</Link>
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        <time dateTime={entry.updatedAt} className={styles.edited}>
          {copy.list.edited} {timeAgo(entry.updatedAt)}
        </time>
      </header>

      <form className={`card ${styles.form}`} onSubmit={save} noValidate aria-label="Edit the entry">
        <div className={styles.row}>
          <div className="field">
            <label htmlFor="entry-name">{copy.entry.nameLabel}</label>
            <input
              id="entry-name"
              className="input"
              type="text"
              value={draft.name}
              maxLength={ENTRY_NAME_MAX}
              autoComplete="off"
              aria-invalid={problem ? true : undefined}
              onChange={(event) => set('name', event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="entry-kind">{copy.entry.kindLabel}</label>
            <select
              id="entry-kind"
              className="input"
              value={draft.kind}
              onChange={(event) => {
                if (isEntryKind(event.target.value)) set('kind', event.target.value);
              }}
            >
              {ENTRY_KINDS.map((value) => (
                <option key={value} value={value}>
                  {entryKinds[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="entry-parent">{copy.entry.parentLabel}</label>
            <ParentSelect
              id="entry-parent"
              value={draft.parentId}
              onChange={(value) => set('parentId', value)}
              lines={parents}
              top={copy.entry.top}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="entry-summary">{copy.entry.summaryLabel}</label>
          <textarea
            id="entry-summary"
            className={`input ${styles.summary}`}
            value={draft.summary}
            maxLength={ENTRY_SUMMARY_MAX}
            aria-describedby="entry-summary-hint"
            onChange={(event) => set('summary', event.target.value)}
          />
          <span id="entry-summary-hint" className="hint">
            {copy.entry.summaryHint}
          </span>
        </div>
        <div className="field">
          <label htmlFor="entry-body">{copy.entry.bodyLabel}</label>
          <textarea
            id="entry-body"
            className={`input ${styles.body}`}
            value={draft.body}
            maxLength={ENTRY_BODY_MAX}
            aria-describedby="entry-body-hint"
            onChange={(event) => set('body', event.target.value)}
          />
          <span id="entry-body-hint" className="hint">
            {copy.entry.bodyHint}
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
            {busy === 'save' ? copy.entry.saving : copy.entry.save}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy !== null}
            onClick={() => setConfirming(true)}
          >
            <Icon name="trash" size={18} />
            {copy.entry.delete}
          </button>
        </div>
      </form>

      <EntryPictureSection entry={entry} onSaved={onSaved} />

      <section className={styles.inside} aria-labelledby="inside-heading">
        <h2 id="inside-heading" className="mist">
          {copy.entry.childrenHeading}
        </h2>
        {inside.length === 0 ? (
          <p className={`mist ${styles.quiet}`}>{copy.entry.childrenEmpty}</p>
        ) : (
          <ul className={styles.children}>
            {inside.map((child) => (
              <li key={child.id} className={`card ${styles.child}`}>
                <Link to={to(child.id)} className={styles.childLink}>
                  <span className={styles.childName}>{titleCase(child.name)}</span>{' '}
                  <span className="pill pill--blue">{entryKinds[child.kind]}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={confirming}
        words={copy.entry.confirm}
        busy={busy === 'delete'}
        onCancel={() => setConfirming(false)}
        onConfirm={remove}
      />
    </>
  );
}
