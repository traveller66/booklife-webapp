import { FeatureError, type Issue } from '../feature-error';

/**
 * The ways a goals request can fail on purpose. Routes map each code to a
 * status; nothing here knows about HTTP.
 */
export type GoalErrorCode =
  | 'invalid' // the input failed validation; `issues` says where
  | 'not_found'; // no account with that id (cannot happen while the local writer is seeded, but the code never assumes)

export type { Issue };

export class GoalError extends FeatureError<GoalErrorCode> {
  constructor(code: GoalErrorCode, message: string, issues: Issue[] = []) {
    super(code, message, issues);
    this.name = 'GoalError';
  }
}
