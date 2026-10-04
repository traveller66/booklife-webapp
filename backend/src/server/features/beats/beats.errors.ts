import { FeatureError, type Issue } from '../feature-error';

/**
 * The ways a beats request can fail on purpose. Routes map each code to a
 * status; nothing here knows about HTTP. A story that is not this
 * account's is simply `not_found`, as is a beat key that is not on the list
 * (an address nothing lives at).
 */
export type BeatErrorCode =
  | 'invalid' // the input failed validation; `issues` says where
  | 'not_found' // no story with that id belongs to this account, or no such beat
  | 'scene_not_found'; // the scene named is not in this story

export type { Issue };

export class BeatError extends FeatureError<BeatErrorCode> {
  constructor(code: BeatErrorCode, message: string, issues: Issue[] = []) {
    super(code, message, issues);
    this.name = 'BeatError';
  }
}
