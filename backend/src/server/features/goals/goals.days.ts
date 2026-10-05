/**
 * The arithmetic of the writer's days, with no database and no clock in it:
 * the service hands in what the repository read, and this turns it into
 * what the Goals page shows. Days are 'YYYY-MM-DD' strings throughout, the
 * writer's own local dates as Postgres computed them (V7), so nothing here
 * needs a time zone: a date plus one is the next date wherever you are.
 */

/** How many days the chart shows, today included. */
export const RECENT_DAYS = 30;

/** The words added on one of the writer's days. */
export interface WordsOnDay {
  day: string;
  words: number;
}

/** What the account holds for goals, and today's date where the writer is. */
export interface GoalSettings {
  today: string;
  timeZone: string;
  dailyTarget: number | null;
  weeklyTarget: number | null;
}

/** Everything the Goals page shows. */
export interface Goals extends GoalSettings {
  todayWords: number;
  /** The Monday the current week began on. */
  weekStart: string;
  weekWords: number;
  /**
   * Days in a row the daily target was met (one word, without a target),
   * ending today, or yesterday while today is still under way.
   */
  streak: number;
  /** The last RECENT_DAYS days, oldest first and today last, every day there (zero when nothing was added). */
  days: WordsOnDay[];
}

const DAY_MS = 86_400_000;

function toTime(day: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) throw new Error(`Not a day: ${day}`);
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function fromTime(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

/** The day `count` days after `day` (before it, when negative). */
export function addDays(day: string, count: number): string {
  return fromTime(toTime(day) + count * DAY_MS);
}

/** The Monday of the week `day` is in: weeks run Monday to Sunday. */
export function weekStart(day: string): string {
  const weekday = new Date(toTime(day)).getUTCDay(); // 0 is Sunday
  return addDays(day, -((weekday + 6) % 7));
}

/** The fewest words that keep a streak going: the daily target, or one word while there is none. */
export function streakThreshold(dailyTarget: number | null): number {
  return dailyTarget ?? 1;
}

/** The `count` days ending `today`, oldest first, with the words read for each and zero for the rest. */
export function lastDays(today: string, rows: WordsOnDay[], count = RECENT_DAYS): WordsOnDay[] {
  const byDay = new Map(rows.map((row) => [row.day, row.words]));
  return Array.from({ length: count }, (_, i) => {
    const day = addDays(today, i - count + 1);
    return { day, words: byDay.get(day) ?? 0 };
  });
}

/** The Goals page's numbers, from the settings, the recent days and the streak the database counted. */
export function summarize(settings: GoalSettings, rows: WordsOnDay[], streak: number): Goals {
  const days = lastDays(settings.today, rows);
  const monday = weekStart(settings.today);
  return {
    ...settings,
    todayWords: days[days.length - 1]!.words,
    weekStart: monday,
    weekWords: days.filter((d) => d.day >= monday).reduce((sum, d) => sum + d.words, 0),
    streak,
    days,
  };
}
