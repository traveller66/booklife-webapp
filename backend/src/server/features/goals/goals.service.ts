import { addDays, RECENT_DAYS, streakThreshold, summarize, type Goals } from './goals.days';
import { GoalError, type Issue } from './goals.errors';
import { createGoalsRepository, type GoalsRepository } from './goals.repository';
import { UpdateGoalsSchema } from './goals.schemas';

/**
 * The work of the goals feature: read where the writer stands (today, the
 * week, the streak, the last thirty days) and set the targets. The words
 * themselves are recorded by Postgres as scenes save (V7); nothing here
 * writes a day. Knows nothing about HTTP; the route decides status codes
 * and whose request this is.
 */
export interface GoalsService {
  get(accountId: string): Promise<Goals>;
  /** Sets the targets, then answers with the whole picture, as `get` does. */
  update(accountId: string, body: unknown): Promise<Goals>;
}

export function createGoalsService(repository: GoalsRepository = createGoalsRepository()): GoalsService {
  async function get(accountId: string): Promise<Goals> {
    const settings = await repository.settings(accountId);
    if (!settings) throw notFound();
    const [rows, streak] = await Promise.all([
      repository.days(accountId, addDays(settings.today, -(RECENT_DAYS - 1)), settings.today),
      repository.streak(accountId, settings.today, streakThreshold(settings.dailyTarget)),
    ]);
    return summarize(settings, rows, streak);
  }

  return {
    get,

    async update(accountId, body) {
      const parsed = UpdateGoalsSchema.safeParse(body);
      if (!parsed.success) {
        const issues: Issue[] = parsed.error.issues.map((issue) => ({
          path: issue.path.map(String).join('.'),
          message: issue.message,
        }));
        throw new GoalError('invalid', 'Those targets cannot be saved as they are.', issues);
      }
      if (!(await repository.updateTargets(accountId, parsed.data))) throw notFound();
      return get(accountId);
    },
  };
}

function notFound(): GoalError {
  return new GoalError('not_found', 'No such account.');
}

let defaultService: GoalsService | undefined;

/** The service the route uses, built once on first use so `next build` needs no database. */
export function goalsService(): GoalsService {
  defaultService ??= createGoalsService();
  return defaultService;
}
