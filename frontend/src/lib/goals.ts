import { api } from './api';

/**
 * The goals API, as functions, and the pure helpers the Goals page needs:
 * wording, progress, the targets form, and the chart's scale. Types mirror
 * the backend's `Goals`. The words themselves are counted by the database as
 * scenes save; nothing here records a day.
 */

/** The words added on one of the writer's days ('YYYY-MM-DD', the writer's own date). */
export interface WordsOnDay {
  day: string;
  words: number;
}

export interface Goals {
  /** Today's date where the writer is. */
  today: string;
  /** The zone the days run in ('Europe/London'). */
  timeZone: string;
  dailyTarget: number | null;
  weeklyTarget: number | null;
  todayWords: number;
  /** The Monday the current week began on. */
  weekStart: string;
  weekWords: number;
  /** Days in a row at the daily target (one word without one), ending today or yesterday. */
  streak: number;
  /** The last thirty days, oldest first, today last. */
  days: WordsOnDay[];
}

export interface GoalsPatch {
  dailyTarget?: number | null;
  weeklyTarget?: number | null;
}

export const DAILY_TARGET_MAX = 100_000;
export const WEEKLY_TARGET_MAX = 700_000;

export function getGoals(): Promise<Goals> {
  return api<{ goals: Goals }>('/api/goals').then((data) => data.goals);
}

/** Sets the targets; answers with the whole picture again. */
export function updateGoals(patch: GoalsPatch): Promise<Goals> {
  return api<{ goals: Goals }>('/api/goals', { method: 'PATCH', body: patch }).then((data) => data.goals);
}

/* ------------------------------------------------------------------ wording */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function parts(day: string): { weekday: number; date: number; month: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) throw new Error(`Not a day: ${day}`);
  const when = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return { weekday: when.getUTCDay(), date: when.getUTCDate(), month: when.getUTCMonth() };
}

/** "Monday 5 October": a day said in full. */
export function longDay(day: string): string {
  const { weekday, date, month } = parts(day);
  return `${WEEKDAYS[weekday]} ${date} ${MONTHS[month]}`;
}

/** "5 Oct": a day under a bar. */
export function shortDay(day: string): string {
  const { date, month } = parts(day);
  return `${date} ${MONTHS[month]!.slice(0, 3)}`;
}

/** "1,250": a count of words, with the thousands marked. */
export function formatNumber(count: number): string {
  return count.toLocaleString('en-GB');
}

/** "1 word", "1,250 words". */
export function wordsCount(count: number): string {
  return `${formatNumber(count)} ${count === 1 ? 'word' : 'words'}`;
}

/* ------------------------------------------------------------------ progress */

/** The fewest words that keep the streak going: the daily target, or one word while there is none. */
export function streakThreshold(dailyTarget: number | null): number {
  return dailyTarget ?? 1;
}

/** How far along a target is, 0 to 1 (never past 1); null when there is no target. */
export function progress(words: number, target: number | null): number | null {
  if (target === null || target <= 0) return null;
  return Math.min(1, Math.max(0, words / target));
}

/** True when today already counts toward the streak. */
export function todayCounts(goals: Pick<Goals, 'todayWords' | 'dailyTarget'>): boolean {
  return goals.todayWords >= streakThreshold(goals.dailyTarget);
}

/** The thirty days' total and the best of them. */
export function recentTotals(days: WordsOnDay[]): {
  total: number;
  best: WordsOnDay | null;
  written: number;
} {
  let total = 0;
  let written = 0;
  let best: WordsOnDay | null = null;
  for (const day of days) {
    total += day.words;
    if (day.words > 0) written += 1;
    if (day.words > 0 && (best === null || day.words > best.words)) best = day;
  }
  return { total, best, written };
}

/* ------------------------------------------------------------------ the targets form */

/** The form's two fields, as typed. */
export interface TargetsDraft {
  daily: string;
  weekly: string;
}

export function targetsDraft(goals: Pick<Goals, 'dailyTarget' | 'weeklyTarget'>): TargetsDraft {
  return {
    daily: goals.dailyTarget === null ? '' : String(goals.dailyTarget),
    weekly: goals.weeklyTarget === null ? '' : String(goals.weeklyTarget),
  };
}

/**
 * Reads a target as typed: empty is no target; "1,500" and " 1500 " are
 * 1500; anything else that is not a whole number of words between 1 and
 * `max` is refused with the reason.
 */
export function parseTarget(text: string, max: number): { value: number | null } | { error: string } {
  const plain = text.trim().replace(/[,\s]/g, '');
  if (plain === '') return { value: null };
  if (!/^\d+$/.test(plain)) return { error: 'A target is a whole number of words.' };
  const value = Number(plain);
  if (value < 1) return { error: 'A target is at least one word.' };
  if (value > max) return { error: `A target is at most ${formatNumber(max)} words.` };
  return { value };
}

/**
 * What the form would change: only the targets that differ from the saved
 * ones, or the reason a field cannot be saved, by field.
 */
export function targetsPatch(
  draft: TargetsDraft,
  saved: Pick<Goals, 'dailyTarget' | 'weeklyTarget'>,
): { patch: GoalsPatch } | { errors: Partial<Record<keyof TargetsDraft, string>> } {
  const daily = parseTarget(draft.daily, DAILY_TARGET_MAX);
  const weekly = parseTarget(draft.weekly, WEEKLY_TARGET_MAX);
  const errors: Partial<Record<keyof TargetsDraft, string>> = {};
  if ('error' in daily) errors.daily = daily.error;
  if ('error' in weekly) errors.weekly = weekly.error;
  if ('error' in daily || 'error' in weekly) return { errors };
  const patch: GoalsPatch = {};
  if (daily.value !== saved.dailyTarget) patch.dailyTarget = daily.value;
  if (weekly.value !== saved.weeklyTarget) patch.weeklyTarget = weekly.value;
  return { patch };
}

/* ------------------------------------------------------------------ the chart's geometry */

/** An SVG path for a column from the baseline up to `top`: its top corners rounded by 4px, its foot square. */
export function column(x: number, top: number, width: number, baseline: number): string {
  const r = Math.max(0, Math.min(4, width / 2, baseline - top));
  return [
    `M${x},${baseline}`,
    `V${top + r}`,
    `A${r},${r} 0 0 1 ${x + r},${top}`,
    `H${x + width - r}`,
    `A${r},${r} 0 0 1 ${x + width},${top + r}`,
    `V${baseline}`,
    'Z',
  ].join(' ');
}

/**
 * A clean top for the chart's axis and the ticks up to it: the step is 1, 2,
 * 2.5 or 5 times a power of ten, so the labels read 0, 500, 1,000, 1,500.
 * Never lower than `max`; at least `count` steps' worth of room.
 */
export function niceScale(max: number, count = 4): { top: number; ticks: number[] } {
  // Nothing to show: the baseline alone, with no numbers above it pretending to mean something.
  if (!(max > 0)) return { top: 1, ticks: [0] };
  const rough = max / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  // Words come whole, so a step is never less than one.
  const step = Math.max(
    1,
    [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough)!,
  );
  const steps = Math.max(1, Math.ceil(max / step - 1e-9));
  const ticks = Array.from({ length: steps + 1 }, (_, i) => Math.round(i * step * 1000) / 1000);
  return { top: ticks[ticks.length - 1]!, ticks };
}
