/**
 * Whose data a request is about.
 *
 * Phase 2 has one writer and no sign-in, so every request belongs to the
 * account V1__init.sql seeded. This is the one seam phase 3 replaces with a
 * session lookup (it will take the request then): routes are the only
 * callers, so when sign-in lands only this file and the routes' one line
 * change, not the services or the SQL.
 */

/** The account V1 inserted. Must match the INSERT at the end of V1__init.sql. */
export const LOCAL_ACCOUNT_ID = '00000000-0000-4000-8000-000000000001';

/** The account the request belongs to. Phase 2: always the local writer. */
export function currentAccountId(): string {
  return LOCAL_ACCOUNT_ID;
}
