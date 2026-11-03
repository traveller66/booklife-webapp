import { celebrations, type Celebration } from '../content/site';

/**
 * Whose birthday it is today (step 35). The content names each birthday by
 * a fingerprint of the sign-in email, so the greeting hashes the signed-in
 * account's address and looks it up for the day on the device's own clock.
 * Pure but for the hash, which is the browser's.
 */

/** How often the greeting comes back while the writer stays signed in: every 30 minutes. */
export const REPEAT_EVERY = 30 * 60 * 1000;

/**
 * The SHA-256 of an email as the content keeps it: trimmed, lower-case, as
 * hex. Null where the browser has no WebCrypto (a plain-http address that is
 * not localhost), and then no one is celebrated.
 */
export async function fingerprint(email: string): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(email.trim().toLowerCase()));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The celebration for this fingerprint on this day, or null. */
export function celebrationOn(
  print: string | null,
  now: Date,
  list: readonly Celebration[] = celebrations,
): Celebration | null {
  if (print === null) return null;
  const month = now.getMonth() + 1;
  const day = now.getDate();
  return (
    list.find((each) => each.emailFingerprint === print && each.month === month && each.day === day) ?? null
  );
}
