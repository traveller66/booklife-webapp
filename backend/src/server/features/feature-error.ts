/**
 * The error every feature throws on purpose. A service refuses with a code
 * (`invalid`, `not_found`, or one of its own) and, for `invalid`, the list of
 * issues that say where the input went wrong. Routes map the code to a
 * status in `src/server/http/feature-errors.ts`; nothing here knows HTTP.
 *
 * Each feature subclasses this with its own narrower code type (StoryError,
 * CharacterError, …) so the service tests can name every refusal, while the
 * route layer handles all of them through this one class.
 */
export interface Issue {
  path: string;
  message: string;
}

export class FeatureError<Code extends string = string> extends Error {
  readonly code: Code;
  readonly issues: Issue[];

  constructor(code: Code, message: string, issues: Issue[] = []) {
    super(message);
    this.name = 'FeatureError';
    this.code = code;
    this.issues = issues;
  }
}
