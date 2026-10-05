import { FeatureError, type Issue } from '../feature-error';

/**
 * The ways a world-entries request can fail on purpose. Routes map each code
 * to a status; nothing here knows about HTTP. A world that is not this
 * account's is simply `not_found`, the same as an entry that is not.
 */
export type EntryErrorCode =
  | 'invalid' // the input failed validation; `issues` says where
  | 'not_found' // no entry (or no world) with that id belongs to this account
  | 'parent_not_found' // the entry it should sit inside is not in this world
  | 'loop' // the move would put the entry inside itself
  | 'art_not_found'; // the picture to show is not this account's

export type { Issue };

export class EntryError extends FeatureError<EntryErrorCode> {
  constructor(code: EntryErrorCode, message: string, issues: Issue[] = []) {
    super(code, message, issues);
    this.name = 'EntryError';
  }
}
