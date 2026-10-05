import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { entryKinds, worlds as copy } from '../content/site';
import { describeError } from '../lib/describe-error';
import { titleCase } from '../lib/text';
import {
  createEntry,
  ENTRY_KINDS,
  ENTRY_NAME_MAX,
  isEntryKind,
  type EntryKind,
  type EntrySummary,
} from '../lib/world-entries';
import { buildTree, flatten, pathTo, type TreeNode } from '../lib/world-tree';
import { Icon } from './Icon';
import styles from './WorldEntriesSection.module.css';

/**
 * Everything in a world, on the world's page: the entries as a tree (each a
 * link to its own page), a filter by kind that lists the matches flat with
 * where each one sits, and a form to add an entry anywhere in the tree. The
 * page owns the list; this section hands back the new one after an add.
 */
export function WorldEntriesSection({
  worldId,
  entries,
  onChange,
}: {
  worldId: string;
  entries: EntrySummary[];
  onChange: (entries: EntrySummary[]) => void;
}) {
  const [kind, setKind] = useState<EntryKind | ''>('');
  const tree = useMemo(() => buildTree(entries), [entries]);
  const matches = useMemo(
    () => (kind === '' ? [] : flatten(tree).filter((line) => line.entry.kind === kind)),
    [tree, kind],
  );

  return (
    <section className={styles.section} aria-labelledby="entries-heading">
      <header className={`mist ${styles.head}`}>
        <h2 id="entries-heading">{copy.entries.heading}</h2>
        <p className={styles.intro}>{copy.entries.intro}</p>
      </header>

      {entries.length === 0 ? (
        <p className={`mist ${styles.quiet}`}>{copy.entries.empty}</p>
      ) : (
        <div className={`card ${styles.tree}`}>
          <div className={`field ${styles.filter}`}>
            <label htmlFor="entries-kind">{copy.entries.filterLabel}</label>
            <select
              id="entries-kind"
              className="input"
              value={kind}
              onChange={(event) => {
                const value = event.target.value;
                setKind(isEntryKind(value) ? value : '');
              }}
            >
              <option value="">{copy.entries.allKinds}</option>
              {ENTRY_KINDS.map((value) => (
                <option key={value} value={value}>
                  {entryKinds[value]}
                </option>
              ))}
            </select>
          </div>

          {kind === '' ? (
            <Branch worldId={worldId} nodes={tree} label={copy.entries.heading} />
          ) : matches.length === 0 ? (
            <p className={styles.quiet}>{copy.entries.noneOfKind}</p>
          ) : (
            <ul className={styles.flat} aria-label={entryKinds[kind]}>
              {matches.map(({ entry }) => {
                const path = pathTo(entries, entry.id);
                return (
                  <li key={entry.id}>
                    <EntryLink worldId={worldId} entry={entry} />
                    {path.length > 0 ? (
                      <span className={styles.within}>
                        {copy.entries.within} {path.map((p) => titleCase(p.name)).join(' › ')}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <AddEntryForm worldId={worldId} entries={entries} onAdded={(entry) => onChange([...entries, entry])} />
    </section>
  );
}

/** One level of the tree, and everything under it. */
function Branch({ worldId, nodes, label }: { worldId: string; nodes: TreeNode[]; label?: string }) {
  return (
    <ul className={styles.branch} aria-label={label}>
      {nodes.map((node) => (
        <li key={node.entry.id}>
          <EntryLink worldId={worldId} entry={node.entry} />
          {node.children.length > 0 ? <Branch worldId={worldId} nodes={node.children} /> : null}
        </li>
      ))}
    </ul>
  );
}

function EntryLink({ worldId, entry }: { worldId: string; entry: EntrySummary }) {
  return (
    <Link to={`/worlds/${worldId}/entries/${entry.id}`} className={styles.entry}>
      {/* The spaces keep the link's name in words: "Gont Place", not "GontPlace". */}
      <span className={styles.name}>{titleCase(entry.name)}</span>{' '}
      <span className="pill pill--blue">{entryKinds[entry.kind]}</span>
      {entry.summary ? (
        <>
          {' '}
          <span className={styles.summary}>{entry.summary}</span>
        </>
      ) : null}
    </Link>
  );
}

function AddEntryForm({
  worldId,
  entries,
  onAdded,
}: {
  worldId: string;
  entries: EntrySummary[];
  onAdded: (entry: EntrySummary) => void;
}) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<EntryKind>('location');
  const [parentId, setParentId] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const places = useMemo(() => flatten(buildTree(entries)), [entries]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setProblem('An entry needs a name.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const { body, ...summary } = await createEntry(worldId, {
        name: trimmed,
        kind,
        parentId: parentId === '' ? null : parentId,
      });
      void body;
      setName('');
      onAdded(summary);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={`card ${styles.form}`} onSubmit={submit} aria-labelledby="add-entry-heading" noValidate>
      <h3 id="add-entry-heading">{copy.entries.add.heading}</h3>
      <div className={styles.row}>
        <div className="field">
          <label htmlFor="entry-name">{copy.entries.add.nameLabel}</label>
          <input
            id="entry-name"
            className="input"
            type="text"
            value={name}
            maxLength={ENTRY_NAME_MAX}
            autoComplete="off"
            aria-invalid={problem ? true : undefined}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="entry-kind">{copy.entries.add.kindLabel}</label>
          <select
            id="entry-kind"
            className="input"
            value={kind}
            onChange={(event) => {
              if (isEntryKind(event.target.value)) setKind(event.target.value);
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
          <label htmlFor="entry-parent">{copy.entries.add.parentLabel}</label>
          <ParentSelect
            id="entry-parent"
            value={parentId}
            onChange={setParentId}
            lines={places}
            top={copy.entries.add.top}
          />
        </div>
      </div>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        <Icon name="plus" size={18} />
        {busy ? copy.entries.add.saving : copy.entries.add.submit}
      </button>
    </form>
  );
}

/**
 * Where an entry sits: the top of the world, or any entry offered, indented
 * by depth so the shape of the tree shows inside the list.
 */
export function ParentSelect({
  id,
  value,
  onChange,
  lines,
  top,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  lines: Array<{ entry: EntrySummary; depth: number }>;
  top: string;
}) {
  return (
    <select id={id} className="input" value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{top}</option>
      {lines.map(({ entry, depth }) => (
        <option key={entry.id} value={entry.id}>
          {'  '.repeat(depth)}
          {titleCase(entry.name)}
        </option>
      ))}
    </select>
  );
}
