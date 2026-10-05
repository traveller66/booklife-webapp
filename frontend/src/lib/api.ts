/**
 * The one door to the network. Every request goes to a relative `/api/...`
 * address on the site's own origin (the Vite dev server forwards it to the
 * backend; in production a host rewrite will), so nothing a reader writes
 * can leave the site. A test in src/test/security.test.ts holds this file to
 * that, and forbids fetch anywhere else.
 */

/** Why a request did not get what it asked for. */
export type ApiFailure =
  | 'unreachable' // no backend answered: the network failed, or a static host answered with the page itself
  | 'not_found' // 404
  | 'invalid' // 400, 411, 413 or 415: the server refused the input; `issues` says where
  | 'signed_out' // 401: no one is signed in, or the session has ended
  | 'refused' // 403 or 429: not allowed from here, or too fast
  | 'failed'; // anything else

export interface Issue {
  path: string;
  message: string;
}

export class ApiError extends Error {
  readonly kind: ApiFailure;
  readonly issues: Issue[];
  readonly status: number | undefined;

  constructor(kind: ApiFailure, message: string, issues: Issue[] = [], status?: number) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.issues = issues;
    this.status = status;
  }
}

/**
 * The window event the door sends when the API answers 401 to anything but
 * sign-in's own routes: the session has ended, so the site should ask the
 * writer to sign in (AccountProvider listens).
 */
export const SIGNED_OUT_EVENT = 'booklife:signed-out';

/** A relative address on the site's own API. The type forbids anything else at compile time. */
export type ApiPath = `/api/${string}`;

const JSON_TYPE = 'application/json';

/**
 * Calls the site's API and returns the JSON it answered with, or throws an
 * ApiError that says why. A 204 resolves to undefined. A request sends JSON
 * (`body`) or, for a picture, a form (`form`), whose type and boundary the
 * browser writes itself; the answer is always JSON.
 */
export async function api<T>(
  path: ApiPath,
  init: { method?: string; body?: unknown; form?: FormData } = {},
): Promise<T> {
  if (!path.startsWith('/api/')) throw new ApiError('failed', 'Only BookLife’s own API can be called.');
  const json = init.form === undefined && init.body !== undefined;

  let response: Response;
  try {
    response = await fetch(path, {
      method: init.method ?? 'GET',
      headers: {
        accept: JSON_TYPE,
        ...(json ? { 'content-type': JSON_TYPE } : {}),
      },
      body: init.form ?? (json ? JSON.stringify(init.body) : undefined),
      credentials: 'same-origin',
    });
  } catch {
    throw unreachable();
  }

  if (response.status === 204) return undefined as T;
  if (!isJson(response)) throw unreachable(); // a static host served index.html for /api/...

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw unreachable();
  }
  if (response.ok) return data as T;

  const body = (typeof data === 'object' && data !== null ? data : {}) as {
    error?: unknown;
    issues?: unknown;
  };
  if (response.status === 401 && !path.startsWith('/api/auth/'))
    window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
  const message = typeof body.error === 'string' ? body.error : 'Something went wrong.';
  const issues = Array.isArray(body.issues) ? body.issues.filter(isIssue) : [];
  throw new ApiError(kindOf(response.status), message, issues, response.status);
}

function isJson(response: Response): boolean {
  return (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() === JSON_TYPE;
}

function isIssue(value: unknown): value is Issue {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Issue).path === 'string' &&
    typeof (value as Issue).message === 'string'
  );
}

export function kindOf(status: number): ApiFailure {
  if (status === 404) return 'not_found';
  if (status === 401) return 'signed_out';
  if (status === 400 || status === 411 || status === 413 || status === 415) return 'invalid';
  if (status === 403 || status === 429) return 'refused';
  return 'failed';
}

function unreachable(): ApiError {
  return new ApiError('unreachable', 'The workshop could not be reached.');
}

/** True when the error means "no backend", as opposed to "the backend said no". */
export function isUnreachable(error: unknown): boolean {
  return error instanceof ApiError && error.kind === 'unreachable';
}
