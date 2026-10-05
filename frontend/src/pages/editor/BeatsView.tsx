import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { acts, beats as sheet, beatsOfAct, type Act, type Beat } from '../../content/beats';
import { editor } from '../../content/site';
import { isUnreachable } from '../../lib/api';
import {
  BEAT_NOTE_MAX,
  beatsByKey,
  clearBeat,
  describePlace,
  listBeats,
  placeBeat,
  saveBeat,
  type Placement,
  type StoryBeat,
} from '../../lib/beats';
import { describeError } from '../../lib/describe-error';
import {
  chapterLabel,
  locateScene,
  manuscriptWords,
  sceneLabel,
  scenesInOrder,
  type ManuscriptChapter,
  type SceneSummary,
} from '../../lib/manuscript';
import { useEditor } from './context';
import styles from './BeatsView.module.css';

const copy = editor.beats;

type Sheet =
  | { state: 'loading' }
  | { state: 'ready'; rows: StoryBeat[] }
  | { state: 'failed'; message: string; retry: boolean };

/**
 * The beat sheet: three acts, fifteen beats, each with what it is for and
 * an example a hover (or a press) away, the writer's own note on what
 * happens there in this story, the scene it happens in, and, once a scene
 * is chosen, whether it falls where the structure expects it. The sheet is
 * drawn from content; only the notes and the scene links come from the
 * server.
 */
export function BeatsView() {
  const { story, manuscript } = useEditor();
  const [loaded, setLoaded] = useState<Sheet>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    listBeats(story.id)
      .then((rows) => {
        if (!cancelled) setLoaded({ state: 'ready', rows });
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setLoaded({ state: 'failed', message: describeError(error), retry: isUnreachable(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [story.id, attempt]);

  const chapters: ManuscriptChapter[] = manuscript.state === 'ready' ? manuscript.chapters : [];
  const scenes = scenesInOrder(chapters);
  const totalWords = manuscriptWords(chapters);
  const rows = loaded.state === 'ready' ? beatsByKey(loaded.rows) : new Map();
  const written =
    loaded.state === 'ready' ? loaded.rows.filter((r) => r.note.trim() !== '' || r.sceneId).length : 0;

  const replace = (row: StoryBeat | null, key: Beat['key']) =>
    setLoaded((current) => {
      if (current.state !== 'ready') return current;
      const others = current.rows.filter((r) => r.beat !== key);
      return { state: 'ready', rows: row ? [...others, row] : others };
    });

  return (
    <section className={styles.view} aria-labelledby="beats-heading">
      <header className={`mist ${styles.head}`}>
        <h2 id="beats-heading">{copy.heading}</h2>
        <p className={styles.intro}>{copy.intro}</p>
        {loaded.state === 'ready' ? (
          <p className={styles.progress}>{`${written} of ${sheet.length} ${copy.progress}`}</p>
        ) : null}
      </header>

      {loaded.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.loading}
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
      {loaded.state === 'ready' && scenes.length === 0 && manuscript.state === 'ready' ? (
        <p className={`mist ${styles.quiet}`}>
          {copy.noScenes} <Link to={`/stories/${story.id}/manuscript`}>{editor.nav.manuscript}</Link>
        </p>
      ) : null}
      {loaded.state === 'ready'
        ? ([1, 2, 3] as Act[]).map((act) => (
            <section key={act} className={styles.act} aria-labelledby={`act-${act}`}>
              <h3 id={`act-${act}`} className={`mist ${styles.actName}`}>
                {acts[act].name}
              </h3>
              <p className={`mist ${styles.actIntro}`}>{acts[act].intro}</p>
              <ol className={styles.beats}>
                {beatsOfAct(act).map((beat) => (
                  <BeatCard
                    key={beat.key}
                    storyId={story.id}
                    beat={beat}
                    row={rows.get(beat.key) ?? null}
                    chapters={chapters}
                    scenes={scenes}
                    totalWords={totalWords}
                    targetWords={story.targetWords}
                    onSaved={(row) => replace(row, beat.key)}
                  />
                ))}
              </ol>
            </section>
          ))
        : null}
    </section>
  );
}

/** "Chapter 2 · Scene 1 · The lane": a scene as the pick list names it. */
function sceneOption(chapters: ManuscriptChapter[], scene: SceneSummary): string {
  const place = locateScene(chapters, scene.id);
  if (!place) return sceneLabel(scene, 0);
  return `Chapter ${place.chapterIndex + 1} · Scene ${place.sceneIndex + 1}${
    scene.title.trim() ? ` · ${sceneLabel(scene, place.sceneIndex)}` : ''
  }`;
}

/** Fills {name} holes in a sentence from the content file. */
function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

function describePlacement(beat: Beat, placement: Placement): string {
  const values = {
    percent: placement.percent,
    offBy: placement.offBy,
    from: beat.place.from,
    to: beat.place.to,
  };
  const sentence =
    placement.verdict === 'on_time'
      ? copy.placement.onTime
      : placement.verdict === 'early'
        ? copy.placement.early
        : copy.placement.late;
  return `${fill(sentence, values)} ${copy.placement[placement.measure]}`;
}

function BeatCard({
  storyId,
  beat,
  row,
  chapters,
  scenes,
  totalWords,
  targetWords,
  onSaved,
}: {
  storyId: string;
  beat: Beat;
  row: StoryBeat | null;
  chapters: ManuscriptChapter[];
  scenes: SceneSummary[];
  totalWords: number;
  targetWords: number | null;
  onSaved: (row: StoryBeat | null) => void;
}) {
  const [note, setNote] = useState(row?.note ?? '');
  const [sceneId, setSceneId] = useState(row?.sceneId ?? '');
  const [busy, setBusy] = useState<'save' | 'clear' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const id = `beat-${beat.key}`;

  const savedNote = row?.note ?? '';
  const savedScene = row?.sceneId ?? '';
  const dirty = note !== savedNote || sceneId !== savedScene;

  // Where the chosen scene falls, against where the beat usually does.
  const chosen = row?.sceneId ? locateScene(chapters, row.sceneId) : null;
  const sceneGone = Boolean(row?.sceneId) && chapters.length > 0 && !chosen;
  const placement = chosen ? placeBeat(beat, chosen, totalWords, targetWords) : null;

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dirty) {
      setMessage(copy.nothingToSave);
      return;
    }
    const patch: { note?: string; sceneId?: string | null } = {};
    if (note !== savedNote) patch.note = note;
    if (sceneId !== savedScene) patch.sceneId = sceneId === '' ? null : sceneId;
    setBusy('save');
    setProblem(null);
    setMessage(null);
    try {
      const saved = await saveBeat(storyId, beat.key, patch);
      onSaved(saved);
      setMessage(copy.saved);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(null);
    }
  };

  const clear = async () => {
    setBusy('clear');
    setProblem(null);
    setMessage(null);
    try {
      await clearBeat(storyId, beat.key);
      onSaved(null);
      setNote('');
      setSceneId('');
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className={`card ${styles.beat}`}>
      <div className={styles.beatHead}>
        <h4 className={styles.beatName} id={`${id}-name`}>
          {beat.name}
        </h4>
        <span className="pill">
          {copy.usualPlace} {describePlace(beat)}
        </span>
        <span className={`${styles.tip} ${open ? styles.tipOpen : ''}`}>
          <button
            type="button"
            className={styles.tipButton}
            aria-label={`${copy.about}: ${beat.name}`}
            aria-describedby={`${id}-about`}
            aria-expanded={open}
            onClick={() => setOpen((on) => !on)}
          >
            ?
          </button>
          <div role="tooltip" id={`${id}-about`} className={styles.bubble}>
            <p className={styles.bubbleLabel}>{copy.explanation}</p>
            <p>{beat.explanation}</p>
            <p className={styles.bubbleLabel}>{copy.example}</p>
            <p>{beat.example}</p>
            <p className={styles.bubbleLabel}>{copy.question}</p>
            <p>{beat.question}</p>
          </div>
        </span>
      </div>

      <form className={styles.form} onSubmit={save} noValidate aria-labelledby={`${id}-name`}>
        <div className="field">
          <label htmlFor={`${id}-note`}>{copy.noteLabel}</label>
          <textarea
            id={`${id}-note`}
            className={`input ${styles.note}`}
            value={note}
            maxLength={BEAT_NOTE_MAX}
            aria-describedby={`${id}-note-hint`}
            onChange={(event) => {
              setMessage(null);
              setNote(event.target.value);
            }}
          />
          <span id={`${id}-note-hint`} className="hint">
            {copy.noteHint} {beat.question}
          </span>
        </div>
        <div className="field">
          <label htmlFor={`${id}-scene`}>{copy.sceneLabel}</label>
          <select
            id={`${id}-scene`}
            className="input"
            value={sceneId}
            disabled={scenes.length === 0 && sceneId === ''}
            onChange={(event) => {
              setMessage(null);
              setSceneId(event.target.value);
            }}
          >
            <option value="">{copy.sceneNone}</option>
            {scenes.map((scene) => (
              <option key={scene.id} value={scene.id}>
                {sceneOption(chapters, scene)}
              </option>
            ))}
          </select>
        </div>
        {chosen ? (
          <p className={`${styles.placement} ${placement ? styles[placement.verdict] : ''}`}>
            <Icon name={placement?.verdict === 'on_time' ? 'check' : 'target'} size={18} />
            <span>
              {placement ? describePlacement(beat, placement) : copy.placement.nothing}{' '}
              <Link to={`/stories/${storyId}/write/${chosen.scene.id}`}>
                {chapterLabel(chosen.chapter, chosen.chapterIndex)} ·{' '}
                {sceneLabel(chosen.scene, chosen.sceneIndex)}
              </Link>
            </span>
          </p>
        ) : null}
        {sceneGone ? (
          <p className={`${styles.placement} ${styles.gone}`}>{copy.placement.sceneGone}</p>
        ) : null}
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
          {row ? (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy !== null}
              aria-label={`${copy.clear}: ${beat.name}`}
              onClick={clear}
            >
              <Icon name="close" size={18} />
              {busy === 'clear' ? copy.clearing : copy.clear}
            </button>
          ) : null}
        </div>
      </form>
    </li>
  );
}
