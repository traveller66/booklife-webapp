import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAccount } from '../components/account-context';
import { BackendNotice } from '../components/BackendNotice';
import { GoalsChart } from '../components/GoalsChart';
import { Icon } from '../components/Icon';
import { findTool, goals as copy, site } from '../content/site';
import { isUnreachable } from '../lib/api';
import { describeError } from '../lib/describe-error';
import {
  formatNumber,
  getGoals,
  progress,
  targetsDraft,
  targetsPatch,
  todayCounts,
  updateGoals,
  wordsCount,
  type Goals,
  type TargetsDraft,
} from '../lib/goals';
import styles from './GoalsPage.module.css';

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; goals: Goals }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * Goals: today's words against the daily target, the week's against the
 * weekly one, the streak, and the last thirty days. The database counts the
 * words as scenes save (V7); this page reads the picture and sets the two
 * targets. A day is the writer's own, in the zone the account holds, which
 * the site keeps in step with the browser.
 */
export function GoalsPage() {
  const tool = findTool('goals');
  const { account } = useAccount();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    getGoals()
      .then((goals) => {
        if (!cancelled) setLoaded({ state: 'ready', goals });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (isUnreachable(error)) setLoaded({ state: 'unreachable' });
        else setLoaded({ state: 'failed', message: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // On a first visit the site may tell the server this browser's zone after
  // the goals were read; read them again, so "today" is the writer's today.
  const zone = account?.timeZone;
  const shownZone = loaded.state === 'ready' ? loaded.goals.timeZone : undefined;
  useEffect(() => {
    if (zone !== undefined && shownZone !== undefined && zone !== shownZone) retry();
  }, [zone, shownZone, retry]);

  const saved = (goals: Goals) => setLoaded({ state: 'ready', goals });

  return (
    <article className={`container ${styles.page}`}>
      <Link to="/#tools" className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        {copy.back}
      </Link>

      <header className={`mist ${styles.head}`}>
        <span className={styles.icon}>
          <Icon name={tool?.icon ?? 'target'} size={34} />
        </span>
        <div>
          <span className="eyebrow">{copy.eyebrow}</span>
          <h1>{copy.heading}</h1>
          <p className={styles.intro}>{copy.intro}</p>
        </div>
      </header>

      {loaded.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.loading}
        </p>
      ) : null}
      {loaded.state === 'unreachable' ? <BackendNotice onRetry={retry} autoRetry={attempt === 0} /> : null}
      {loaded.state === 'failed' ? (
        <p className="alert" role="alert">
          {loaded.message}
        </p>
      ) : null}

      {loaded.state === 'ready' ? (
        <>
          <section className={styles.tiles} aria-label={copy.now}>
            <TodayTile goals={loaded.goals} />
            <WeekTile goals={loaded.goals} />
            <StreakTile goals={loaded.goals} />
          </section>

          <section className={`card ${styles.panel}`} aria-labelledby="goals-chart-heading">
            <h2 id="goals-chart-heading">{copy.chart.heading}</h2>
            <p className={styles.panelIntro}>{copy.chart.intro}</p>
            <GoalsChart days={loaded.goals.days} dailyTarget={loaded.goals.dailyTarget} />
          </section>

          <TargetsForm goals={loaded.goals} onSaved={saved} />

          <section className={`mist ${styles.how}`} aria-labelledby="goals-how-heading">
            <h2 id="goals-how-heading">{copy.howItCounts.heading}</h2>
            <p>{copy.howItCounts.added}</p>
            <p>
              {`${copy.howItCounts.zonePrefix} `}
              <strong>{loaded.goals.timeZone.replace(/_/g, ' ')}</strong>
              {` ${copy.howItCounts.zoneSuffix}`}
            </p>
            <p>{copy.howItCounts.since}</p>
          </section>
        </>
      ) : null}

      <p className={`mist ${styles.promise}`}>{site.promise}</p>
    </article>
  );
}

/* ------------------------------------------------------------------ the tiles */

function Meter({ words, target, label }: { words: number; target: number; label: string }) {
  const share = progress(words, target) ?? 0;
  return (
    <div
      className={styles.meter}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={target}
      aria-valuenow={Math.min(words, target)}
      aria-valuetext={`${formatNumber(words)} of ${wordsCount(target)}`}
    >
      <span className={styles.meterFill} style={{ width: `${share * 100}%` }} />
    </div>
  );
}

function TodayTile({ goals }: { goals: Goals }) {
  const target = goals.dailyTarget;
  return (
    <div className={`card ${styles.tile}`}>
      <h2 className={styles.tileHeading}>{copy.today.heading}</h2>
      <p className={styles.value}>{formatNumber(goals.todayWords)}</p>
      {target === null ? (
        <>
          <p className={styles.unit}>{goals.todayWords === 1 ? 'word' : 'words'}</p>
          <p className={styles.note}>{copy.today.noTarget}</p>
        </>
      ) : (
        <>
          <p className={styles.unit}>{`${copy.today.ofTarget} ${wordsCount(target)}`}</p>
          <Meter words={goals.todayWords} target={target} label={copy.today.heading} />
          <p className={styles.note}>
            {goals.todayWords >= target
              ? copy.today.met
              : `${formatNumber(target - goals.todayWords)} ${copy.today.toGo}`}
          </p>
        </>
      )}
    </div>
  );
}

function WeekTile({ goals }: { goals: Goals }) {
  const target = goals.weeklyTarget;
  return (
    <div className={`card ${styles.tile}`}>
      <h2 className={styles.tileHeading}>{copy.week.heading}</h2>
      <p className={styles.value}>{formatNumber(goals.weekWords)}</p>
      {target === null ? (
        <>
          <p className={styles.unit}>{`${goals.weekWords === 1 ? 'word' : 'words'} ${copy.week.since}`}</p>
          <p className={styles.note}>{copy.week.noTarget}</p>
        </>
      ) : (
        <>
          <p className={styles.unit}>{`${copy.today.ofTarget} ${wordsCount(target)} ${copy.week.since}`}</p>
          <Meter words={goals.weekWords} target={target} label={copy.week.heading} />
          <p className={styles.note}>
            {goals.weekWords >= target
              ? copy.week.met
              : `${formatNumber(target - goals.weekWords)} ${copy.week.toGo}`}
          </p>
        </>
      )}
    </div>
  );
}

function StreakTile({ goals }: { goals: Goals }) {
  const counts = todayCounts(goals);
  let note: string = copy.streak.keepGoing;
  if (counts) note = copy.streak.counting;
  else if (goals.streak === 0) note = copy.streak.none;
  return (
    <div className={`card ${styles.tile}`}>
      <h2 className={styles.tileHeading}>{copy.streak.heading}</h2>
      <p className={styles.value}>{formatNumber(goals.streak)}</p>
      <p className={styles.unit}>
        {`${goals.streak === 1 ? 'day' : 'days'} ${
          goals.dailyTarget === null ? copy.streak.unitAny : copy.streak.unitTarget
        }`}
      </p>
      <p className={styles.note}>{note}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ the targets */

function TargetsForm({ goals, onSaved }: { goals: Goals; onSaved: (goals: Goals) => void }) {
  const [draft, setDraft] = useState<TargetsDraft>(() => targetsDraft(goals));
  const [errors, setErrors] = useState<Partial<Record<keyof TargetsDraft, string>>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const change = (field: keyof TargetsDraft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setMessage(null);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProblem(null);
    const result = targetsPatch(draft, goals);
    if ('errors' in result) {
      setErrors(result.errors);
      setMessage(null);
      return;
    }
    setErrors({});
    if (Object.keys(result.patch).length === 0) {
      setMessage(copy.targets.nothingToSave);
      return;
    }
    setBusy(true);
    try {
      const fresh = await updateGoals(result.patch);
      setDraft(targetsDraft(fresh));
      setMessage(copy.targets.saved);
      onSaved(fresh);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const field = (name: keyof TargetsDraft, label: string, hint: string) => {
    const id = `goal-${name}`;
    const error = errors[name];
    return (
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <input
          id={id}
          className="input"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={draft[name]}
          aria-describedby={error ? `${id}-hint ${id}-error` : `${id}-hint`}
          aria-invalid={error ? true : undefined}
          onChange={(event) => change(name, event.target.value)}
        />
        <span id={`${id}-hint`} className="hint">
          {hint}
        </span>
        {error ? (
          <span id={`${id}-error`} className={styles.fieldError}>
            {error}
          </span>
        ) : null}
      </div>
    );
  };

  return (
    <form
      className={`card ${styles.panel} ${styles.form}`}
      onSubmit={submit}
      aria-labelledby="goal-targets-heading"
      noValidate
    >
      <h2 id="goal-targets-heading">{copy.targets.heading}</h2>
      <p className={styles.panelIntro}>{copy.targets.intro}</p>
      <div className={styles.fields}>
        {field('daily', copy.targets.dailyLabel, copy.targets.dailyHint)}
        {field('weekly', copy.targets.weeklyLabel, copy.targets.weeklyHint)}
      </div>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <div className={styles.actions}>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          <Icon name="check" size={18} />
          {busy ? copy.targets.saving : copy.targets.save}
        </button>
        <p className={styles.saved} role="status">
          {message}
        </p>
      </div>
    </form>
  );
}
