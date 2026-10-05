import { FeatureError, type Issue } from '../feature-error';

/**
 * The ways a notes request can fail on purpose. Routes map each code to a
 * status; nothing here knows about HTTP.
 */
export type NoteErrorCode =
  | 'invalid' // the input failed validation; `issues` says where
  | 'not_found' // no such note for this account
  | 'story_not_found'; // the story to tie the note to is not this account's

export type { Issue };

export class NoteError extends FeatureError<NoteErrorCode> {
  constructor(code: NoteErrorCode, message: string, issues: Issue[] = []) {
    super(code, message, issues);
    this.name = 'NoteError';
  }
}
