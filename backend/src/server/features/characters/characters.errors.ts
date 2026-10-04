import { FeatureError, type Issue } from '../feature-error';

/**
 * The ways a characters request can fail on purpose. Routes map each code to
 * a status; nothing here knows about HTTP. A story that is not this
 * account's is simply `not_found`, the same as a character that is not.
 */
export type CharacterErrorCode =
  | 'invalid' // the input failed validation; `issues` says where
  | 'not_found'; // no character (or no story) with that id belongs to this account

export type { Issue };

export class CharacterError extends FeatureError<CharacterErrorCode> {
  constructor(code: CharacterErrorCode, message: string, issues: Issue[] = []) {
    super(code, message, issues);
    this.name = 'CharacterError';
  }
}
