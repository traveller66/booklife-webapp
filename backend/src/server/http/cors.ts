/**
 * CORS ("cross-origin resource sharing") rules.
 *
 * Browsers block a page on one address (e.g. http://localhost:5174) from
 * reading responses from another (http://localhost:8457) unless the server
 * says that page is allowed. These helpers decide who is allowed and build the
 * headers that say so. They are plain functions so they are easy to test;
 * src/proxy.ts applies them to every /api request.
 */

export const ALLOWED_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
export const ALLOWED_HEADERS = 'Content-Type, Authorization';
/** How long (seconds) a browser may cache a preflight answer. */
export const PREFLIGHT_MAX_AGE = '600';

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Turns an allowed-origin pattern into a matcher. A `*` stands for exactly one
 * hostname label (letters, digits, hyphens), so
 *   https://booklife-*.vercel.app  matches  https://booklife-git-main-me.vercel.app
 * but never  https://evil.com/.vercel.app  or  https://a.b.vercel.app.
 */
function toMatcher(pattern: string): RegExp {
  const body = pattern.split('*').map(escapeRegExp).join('[a-z0-9-]+');
  // The pattern is operator-configured and every regex character in it is
  // escaped above, so this cannot become a different expression.
  // eslint-disable-next-line security/detect-non-literal-regexp
  return new RegExp(`^${body}$`, 'i');
}

export function isOriginAllowed(
  origin: string | null | undefined,
  allowed: readonly string[],
): origin is string {
  if (!origin) return false;
  // A bare "*" would allow everyone, and with credentials that is never safe.
  return allowed.some((pattern) => pattern !== '*' && toMatcher(pattern).test(origin));
}

/** Headers added to normal responses for an allowed origin. */
export function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    // Lets the site send cookies later (sign-in). Only ever paired with a
    // specific origin, never with "*".
    'Access-Control-Allow-Credentials': 'true',
    Vary: 'Origin',
  };
}

/** Headers for the browser's OPTIONS "preflight" question. */
export function preflightHeaders(origin: string): Record<string, string> {
  return {
    ...corsHeaders(origin),
    'Access-Control-Allow-Methods': ALLOWED_METHODS,
    'Access-Control-Allow-Headers': ALLOWED_HEADERS,
    'Access-Control-Max-Age': PREFLIGHT_MAX_AGE,
  };
}
