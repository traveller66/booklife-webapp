import { FeatureError, type Issue } from '../feature-error';

/**
 * The ways a sign-in request can fail on purpose. Routes map each code to a
 * status (`unauthenticated` → 401, `forbidden` → 403, `not_found` → 404,
 * the rest → 400); nothing here knows about HTTP.
 */
export type AuthErrorCode =
  | 'invalid' // the input failed validation, or an email and password do not match; `issues` says where
  | 'unauthenticated' // no session, or one that has ended
  | 'forbidden' // signed in, but not the owner
  | 'not_found' // no such invite, or one that is used or out of date; no such family member
  | 'invite_needed' // the workshop has an owner, so joining takes an invite
  | 'email_taken'; // that email already has an account

export type { Issue };

export class AuthError extends FeatureError<AuthErrorCode> {
  constructor(code: AuthErrorCode, message: string, issues: Issue[] = []) {
    super(code, message, issues);
    this.name = 'AuthError';
  }
}
