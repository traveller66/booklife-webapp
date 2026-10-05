import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import {
  declaredLength,
  fromOwnSite,
  isFormRequest,
  isJsonRequest,
  MAX_UPLOAD_BYTES,
  readCapped,
  readJson,
} from './guards';
import { problem } from './responses';

/**
 * The checks every write route runs, in order, before it reads anything:
 * the request came from the website (403), it declares a JSON body of a sane
 * size (415), and the body really is JSON within the limit (400). Returns the
 * parsed body, or the refusal to send back as it is.
 */
export type GuardedBody = { body: unknown } | { refused: NextResponse };

export const REFUSALS = {
  origin: 'Requests that change things must come from the BookLife website.',
  type: 'Send JSON: Content-Type: application/json.',
  body: 'The body is not valid JSON, or is larger than allowed.',
  formType: 'Send the picture as a form: Content-Type: multipart/form-data, with its size.',
  tooLarge: `A picture can be at most ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB. Save a smaller copy and try again.`,
  form: 'The form could not be read: one file, named "file", and each field once.',
} as const;

/** An upload's form, read: at most one file (named `file`) and text fields, each once. */
export interface UploadForm {
  file: { bytes: Buffer; name: string } | null;
  fields: Record<string, string>;
}

export type GuardedUpload = { upload: UploadForm } | { refused: NextResponse };

/**
 * The checks an upload runs before anything looks at the picture: from the
 * website (403); a multipart form (415) that says how large it is (411) and
 * is within MAX_UPLOAD_BYTES, by what it says and by what arrives (413);
 * a form that parses, with one file at most and no field twice (400).
 */
export async function guardUpload(request: NextRequest): Promise<GuardedUpload> {
  const refusal = refuseStranger(request);
  if (refusal) return { refused: refusal };
  if (!isFormRequest(request)) return { refused: problem(415, REFUSALS.formType) };
  const length = declaredLength(request);
  if (length === null) return { refused: problem(411, REFUSALS.formType) };
  if (length > MAX_UPLOAD_BYTES) return { refused: problem(413, REFUSALS.tooLarge) };
  const bytes = await readCapped(request, MAX_UPLOAD_BYTES);
  if (!bytes) return { refused: problem(413, REFUSALS.tooLarge) };

  let form: FormData;
  try {
    form = await new Response(new Uint8Array(bytes), {
      headers: { 'content-type': request.headers.get('content-type') ?? '' },
    }).formData();
  } catch {
    return { refused: problem(400, REFUSALS.form) };
  }

  const fields = new Map<string, string>();
  let file: UploadForm['file'] = null;
  for (const [name, value] of form.entries()) {
    if (typeof value === 'string') {
      if (fields.has(name)) return { refused: problem(400, REFUSALS.form) };
      fields.set(name, value);
    } else {
      if (name !== 'file' || file) return { refused: problem(400, REFUSALS.form) };
      file = { bytes: Buffer.from(await value.arrayBuffer()), name: value.name };
    }
  }
  return { upload: { file, fields: Object.fromEntries(fields) } };
}

export async function guardWrite(request: NextRequest): Promise<GuardedBody> {
  const refusal = refuseStranger(request);
  if (refusal) return { refused: refusal };
  if (!isJsonRequest(request)) return { refused: problem(415, REFUSALS.type) };
  const body = await readJson(request);
  if (body === undefined) return { refused: problem(400, REFUSALS.body) };
  return { body };
}

/** The origin check alone, for writes with no body (DELETE). */
export function refuseStranger(request: Pick<NextRequest, 'headers'>): NextResponse | undefined {
  return fromOwnSite(request) ? undefined : problem(403, REFUSALS.origin);
}
