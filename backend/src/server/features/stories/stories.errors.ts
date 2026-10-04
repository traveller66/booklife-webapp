import { FeatureError, type Issue } from '../feature-error';

/**
 * The ways a stories request can fail on purpose. Routes map each code to a
 * status; nothing here knows about HTTP.
 */
export type StoryErrorCode =
  | 'invalid' // the input failed validation; `issues` says where
  | 'not_found' // no story with that id belongs to this account
  | 'world_not_found'; // the world named by worldId is not this account's

export type { Issue };

export class StoryError extends FeatureError<StoryErrorCode> {
  constructor(code: StoryErrorCode, message: string, issues: Issue[] = []) {
    super(code, message, issues);
    this.name = 'StoryError';
  }
}
