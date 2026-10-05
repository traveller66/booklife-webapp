import { FeatureError, type Issue } from '../feature-error';

/**
 * The ways an Art Grab request can fail on purpose. Routes map each code to
 * a status; nothing here knows about HTTP.
 */
export type ArtErrorCode =
  | 'invalid' // the input failed validation, or the file is not a picture it can keep; `issues` says where
  | 'not_found' // no such picture (or story, for the page order) for this account
  | 'story_not_found' // the story to keep it with is not this account's
  | 'character_not_found'; // the character is not in the picture's story

export type { Issue };

export class ArtError extends FeatureError<ArtErrorCode> {
  constructor(code: ArtErrorCode, message: string, issues: Issue[] = []) {
    super(code, message, issues);
    this.name = 'ArtError';
  }
}
