import { FeatureError, type Issue } from '../feature-error';

/**
 * The ways an export request can fail on purpose. Routes map each code to a
 * status; nothing here knows about HTTP.
 */
export type ExportErrorCode =
  | 'invalid' // the query failed validation; `issues` says where
  | 'not_found'; // the story or character named is not this account's

export type { Issue };

export class ExportError extends FeatureError<ExportErrorCode> {
  constructor(code: ExportErrorCode, message: string, issues: Issue[] = []) {
    super(code, message, issues);
    this.name = 'ExportError';
  }
}
