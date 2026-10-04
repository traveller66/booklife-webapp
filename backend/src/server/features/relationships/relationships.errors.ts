import { FeatureError, type Issue } from '../feature-error';

/**
 * The ways a relationships request can fail on purpose. Routes map each code
 * to a status; nothing here knows about HTTP. `not_found` is the only 404;
 * the rest are refusals of the input.
 */
export type RelationshipErrorCode =
  | 'invalid' // the input failed validation; `issues` says where
  | 'not_found' // no relationship (or no story) with that id belongs to this account
  | 'character_not_found' // one of the two characters is not in this story (Postgres refused the key)
  | 'already_linked'; // the pair has a relationship already (one row per pair)

export type { Issue };

export class RelationshipError extends FeatureError<RelationshipErrorCode> {
  constructor(code: RelationshipErrorCode, message: string, issues: Issue[] = []) {
    super(code, message, issues);
    this.name = 'RelationshipError';
  }
}
