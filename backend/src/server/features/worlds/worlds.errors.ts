import { FeatureError, type Issue } from '../feature-error';

/**
 * The ways a worlds request can fail on purpose. Routes map each code to a
 * status; nothing here knows about HTTP. A world that is not this account's
 * is simply `not_found`.
 */
export type WorldErrorCode =
  | 'invalid' // the input failed validation; `issues` says where
  | 'not_found'; // no world with that id belongs to this account

export type { Issue };

export class WorldError extends FeatureError<WorldErrorCode> {
  constructor(code: WorldErrorCode, message: string, issues: Issue[] = []) {
    super(code, message, issues);
    this.name = 'WorldError';
  }
}
