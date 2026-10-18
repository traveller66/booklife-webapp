import { FeatureError, type Issue } from '../feature-error';

/**
 * The ways a characters request can fail on purpose. Routes map each code to
 * a status; nothing here knows about HTTP. A story that is not this
 * account's is simply `not_found`, the same as a character that is not.
 */
export type CharacterErrorCode =
  | 'invalid' // the input failed validation; `issues` says where
  | 'not_found' // no character (or no story) with that id belongs to this account
  | 'story_not_found' // a change names a story that is not on this account's shelf (400, on storyId)
  | 'in_story'; // the character is still a scene's point of view, in a tie or in a picture of their story (400)

export type { Issue };

export class CharacterError extends FeatureError<CharacterErrorCode> {
  constructor(code: CharacterErrorCode, message: string, issues: Issue[] = []) {
    super(code, message, issues);
    this.name = 'CharacterError';
  }
}
