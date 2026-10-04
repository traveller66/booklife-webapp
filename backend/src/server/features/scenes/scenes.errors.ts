import { FeatureError, type Issue } from '../feature-error';

/**
 * The ways a scenes request can fail on purpose. Routes map each code to a
 * status; nothing here knows about HTTP. A chapter that is not this
 * account's is simply `not_found`, the same as a scene that is not.
 */
export type SceneErrorCode =
  | 'invalid' // the input failed validation; `issues` says where
  | 'not_found' // no scene (or no chapter) with that id belongs to this account
  | 'chapter_not_found' // a move named a chapter that is not in this story
  | 'character_not_found'; // the point-of-view character is not in this story

export type { Issue };

export class SceneError extends FeatureError<SceneErrorCode> {
  constructor(code: SceneErrorCode, message: string, issues: Issue[] = []) {
    super(code, message, issues);
    this.name = 'SceneError';
  }
}
