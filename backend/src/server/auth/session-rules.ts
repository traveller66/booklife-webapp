/**
 * How long sign-in's secrets last. Kept apart from the repository so the
 * proxy and the cookie can know them without loading the database driver.
 */

/** A session: thirty days, then sign in again. */
export const SESSION_DAYS = 30;
/** An invite or a reset link: a week, then ask for a new one. */
export const INVITE_DAYS = 7;
