import { FeatureError, type Issue } from '../feature-error';

/**
 * The ways an accounts request can fail on purpose. Routes map each code to
 * a status; nothing here knows about HTTP.
 */
export type AccountErrorCode =
  | 'invalid' // the input failed validation; `issues` says where
  | 'not_found'; // no account with that id (cannot happen while the local writer is seeded, but the code never assumes)

export type { Issue };

export class AccountError extends FeatureError<AccountErrorCode> {
  constructor(code: AccountErrorCode, message: string, issues: Issue[] = []) {
    super(code, message, issues);
    this.name = 'AccountError';
  }
}
