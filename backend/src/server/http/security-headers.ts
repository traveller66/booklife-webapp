/**
 * Headers every API response carries. The API serves JSON to the website and
 * nothing else, so the policy is as tight as it can be: no content of any
 * kind may be loaded or framed, responses are never cached, and the browser
 * must trust the declared content type.
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy':
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Resource-Policy': 'same-site',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

/**
 * Adds every security header to `headers`, replacing any value already
 * there, except those named in `leave` (for the proxy, when the route sets
 * them itself).
 */
export function applySecurityHeaders(headers: Headers, leave: readonly string[] = []): Headers {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!leave.includes(name)) headers.set(name, value);
  }
  return headers;
}
