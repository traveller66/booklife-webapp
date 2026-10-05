import { FeatureError, type Issue } from '../feature-error';

/**
 * The ways a chapters request can fail on purpose. Routes map each code to
 * a status; nothing here knows about HTTP. A story that is not this
 * account's is simply `not_found`, the same as a chapter that is not.
 */
export type ChapterErrorCode =
  | 'invalid' // the input failed validation; `issues` says where
  | 'not_found'; // no chapter (or no story) with that id belongs to this account

export type { Issue };

export class ChapterError extends FeatureError<ChapterErrorCode> {
  constructor(code: ChapterErrorCode, message: string, issues: Issue[] = []) {
    super(code, message, issues);
    this.name = 'ChapterError';
  }
}
