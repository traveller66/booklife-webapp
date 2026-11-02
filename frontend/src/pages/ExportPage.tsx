import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { useAccount } from '../components/account-context';
import { BackendNotice } from '../components/BackendNotice';
import { Icon } from '../components/Icon';
import { exports as copy, findTool } from '../content/site';
import { isDefaultName } from '../lib/account';
import { isUnreachable } from '../lib/api';
import { listAllCharacters, type CharacterSummary } from '../lib/characters';
import { describeError } from '../lib/describe-error';
import { choiceFromSearch, getExport, isExportTarget, namesOne, type ExportTarget } from '../lib/export';
import { characterFile, exportFolder } from '../lib/export-files';
import { type FileFormat } from '../lib/manuscript-file';
import { saveFile } from '../lib/save-file';
import { listStories, type Story } from '../lib/stories';
import { titleCase } from '../lib/text';
import { ZIP_TYPE, zipFiles } from '../lib/zip';
import styles from './ExportPage.module.css';

type Choices =
  | { state: 'loading' }
  | { state: 'ready'; stories: Story[]; characters: CharacterSummary[] }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * Export: the writer's work as files they keep. The page reads the shelf
 * (put-away stories too) and everyone, so a story or a character can be
 * chosen; one request then brings everything the choice holds, the files
 * are made on the page (lib/export-files.ts), zipped there (lib/zip.ts)
 * and handed to the browser to save. A link from a story or a profile
 * arrives with that item already chosen (`?story=…`, `?character=…`).
 */
export function ExportPage() {
  const tool = findTool('export');
  const { account } = useAccount();
  const { search } = useLocation();
  const chosen = choiceFromSearch(search);
  const [choices, setChoices] = useState<Choices>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [target, setTarget] = useState<ExportTarget>(chosen?.target ?? 'everything');
  const [storyId, setStoryId] = useState(chosen?.target === 'story' ? (chosen.id ?? '') : '');
  const [characterId, setCharacterId] = useState(chosen?.target === 'character' ? (chosen.id ?? '') : '');
  const [format, setFormat] = useState<FileFormat>('txt');
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setChoices({ state: 'loading' });
    Promise.all([listStories(false), listStories(true), listAllCharacters()])
      .then(([shelf, putAway, characters]) => {
        if (cancelled) return;
        setChoices({ state: 'ready', stories: [...shelf, ...putAway], characters });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (isUnreachable(error)) setChoices({ state: 'unreachable' });
        else setChoices({ state: 'failed', message: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const stories = choices.state === 'ready' ? choices.stories : [];
  const characters = choices.state === 'ready' ? choices.characters : [];
  // The item chosen, or the first there is: a link may name one that has since gone.
  const story = stories.find((s) => s.id === storyId) ?? stories[0];
  const character = characters.find((c) => c.id === characterId) ?? characters[0];
  const can = (what: ExportTarget) =>
    what === 'everything' || (what.startsWith('stor') ? stories.length > 0 : characters.length > 0);
  // A target with nothing to export falls back to the whole workshop once the lists are in.
  const wanted = choices.state === 'ready' && !can(target) ? 'everything' : target;

  const make = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (choices.state !== 'ready') return;
    setBusy(true);
    setMade(null);
    setProblem(null);
    try {
      const id = wanted === 'story' ? story?.id : wanted === 'character' ? character?.id : undefined;
      const bundle = await getExport(namesOne(wanted) ? { target: wanted, id } : { target: wanted });
      const options = {
        format,
        madeAt: new Date(),
        writer: account && !isDefaultName(account.displayName) ? account.displayName : null,
      };
      if (bundle.target === 'character') {
        const file = characterFile(bundle, options);
        saveFile(file.name, file.type, file.text);
        setMade(file.name);
      } else {
        const folder = exportFolder(bundle, options);
        saveFile(folder.name, ZIP_TYPE, zipFiles(folder.entries, options.madeAt));
        setMade(folder.name);
      }
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const option = (what: ExportTarget, label: string, hint?: string) => (
    <div className={styles.option}>
      <label className={styles.choice}>
        <input
          type="radio"
          name="what"
          value={what}
          checked={wanted === what}
          disabled={!can(what)}
          onChange={(event) => {
            if (isExportTarget(event.target.value)) setTarget(event.target.value);
          }}
        />
        {label}
      </label>
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  );

  return (
    <article className={`container ${styles.page}`}>
      <Link to="/#tools" className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        The Workshop
      </Link>

      <header className={`mist ${styles.head}`}>
        <span className={styles.icon}>
          <Icon name={tool?.icon ?? 'download'} size={34} />
        </span>
        <div>
          <span className="eyebrow">{copy.eyebrow}</span>
          <h1>{copy.heading}</h1>
          <p className={styles.intro}>{copy.intro}</p>
        </div>
      </header>

      {choices.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.loading}
        </p>
      ) : null}
      {choices.state === 'unreachable' ? <BackendNotice onRetry={retry} autoRetry={attempt === 0} /> : null}
      {choices.state === 'failed' ? (
        <p className="alert" role="alert">
          {choices.message}
        </p>
      ) : null}

      {choices.state === 'ready' ? (
        <form className={`card ${styles.form}`} onSubmit={(event) => void make(event)} noValidate>
          <fieldset className={styles.fieldset}>
            <legend>{copy.what.legend}</legend>
            {option('story', copy.what.story, stories.length === 0 ? copy.what.noStories : undefined)}
            {wanted === 'story' && story ? (
              <div className={`field ${styles.which}`}>
                <label htmlFor="export-story">{copy.what.storyLabel}</label>
                <select
                  id="export-story"
                  className="input"
                  value={story.id}
                  onChange={(event) => setStoryId(event.target.value)}
                >
                  {stories.map((s) => (
                    <option key={s.id} value={s.id}>
                      {titleCase(s.title)}
                      {s.archivedAt === null ? '' : ` (${copy.what.putAway})`}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            {option('stories', copy.what.stories, copy.what.storiesHint)}
            {option(
              'character',
              copy.what.character,
              characters.length === 0 ? copy.what.noCharacters : undefined,
            )}
            {wanted === 'character' && character ? (
              <div className={`field ${styles.which}`}>
                <label htmlFor="export-character">{copy.what.characterLabel}</label>
                <select
                  id="export-character"
                  className="input"
                  value={character.id}
                  onChange={(event) => setCharacterId(event.target.value)}
                >
                  {characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.storyTitle === null ? ` (${copy.what.sketch})` : ` (${titleCase(c.storyTitle)})`}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            {option('characters', copy.what.characters, copy.what.charactersHint)}
            {option('everything', copy.what.everything, copy.what.everythingHint)}
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend>{copy.format.legend}</legend>
            {(['txt', 'md'] as const).map((value) => (
              <div key={value} className={styles.option}>
                <label className={styles.choice}>
                  <input
                    type="radio"
                    name="format"
                    value={value}
                    checked={format === value}
                    onChange={() => setFormat(value)}
                  />
                  {value === 'txt' ? copy.format.text : copy.format.markdown}
                </label>
                <span className="hint">
                  {value === 'txt' ? copy.format.textHint : copy.format.markdownHint}
                </span>
              </div>
            ))}
          </fieldset>

          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Icon name="download" size={18} />
            {busy ? copy.making : copy.make}
          </button>
          <p className={styles.status} role="status">
            {made ? `“${made}” ${copy.made}` : ''}
          </p>
          {problem ? (
            <p className="alert" role="alert">
              {problem}
            </p>
          ) : null}
          <p className={`mist ${styles.note}`}>{copy.pictures}</p>
        </form>
      ) : null}
    </article>
  );
}
