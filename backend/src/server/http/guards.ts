import type { NextRequest } from 'next/server';
import { getAllowedOrigins } from '@/server/config/env';
import { isOriginAllowed } from './cors';

/**
 * Checks a request has to pass before a route is allowed to change anything.
 * Pure functions over the request, so they are tested without a server.
 * No route in phase 1 writes yet; these are ready for the first one.
 */

/** The largest JSON body any route accepts. A novel's worth of text is far smaller. */
export const MAX_BODY_BYTES = 256 * 1024;

/**
 * True when the request comes from the website itself (or a tool with no
 * browser origin, such as curl in development). A browser request from any
 * other site is refused: this is the first line of defence against
 * cross-site request forgery, before cookies or tokens exist.
 */
export function fromOwnSite(request: Pick<NextRequest, 'headers'>, allowed = getAllowedOrigins()): boolean {
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite === 'same-origin' || fetchSite === 'same-site' || fetchSite === 'none') return true;
  if (fetchSite === 'cross-site') return isOriginAllowed(request.headers.get('origin'), allowed);
  // No Sec-Fetch-Site header: not a modern browser. Fall back to Origin, then Referer.
  const origin = request.headers.get('origin');
  if (origin) return isOriginAllowed(origin, allowed);
  const referer = request.headers.get('referer');
  if (referer) return isOriginAllowed(originOf(referer), allowed);
  return true;
}

/** True when the body is declared as JSON and not absurdly large. */
export function isJsonRequest(request: Pick<NextRequest, 'headers'>): boolean {
  const type = request.headers.get('content-type') ?? '';
  const mediaType = type.split(';')[0]?.trim().toLowerCase();
  if (mediaType !== 'application/json') return false;
  const length = Number(request.headers.get('content-length') ?? '0');
  return Number.isFinite(length) && length <= MAX_BODY_BYTES;
}

/**
 * Reads the body as JSON with the size limit enforced on what actually
 * arrives, not just what Content-Length claims. Returns `undefined` when the
 * body is missing, too large or not JSON.
 */
export async function readJson(request: Pick<NextRequest, 'text'>): Promise<unknown | undefined> {
  const text = await request.text();
  if (!text || Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}
