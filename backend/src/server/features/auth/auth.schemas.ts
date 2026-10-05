import { z } from 'zod';

/**
 * Every input sign-in accepts. Limits mirror the CHECKs on `accounts` and
 * `invites` (V1, V10). Objects are strict: an unknown key is an error.
 */

export const DISPLAY_NAME_MAX = 80;
export const EMAIL_MAX = 254;
export const PASSWORD_MIN = 10;
/** Long enough for any passphrase; short enough that hashing it costs nothing extra. */
export const PASSWORD_MAX = 200;
export const NOTE_MAX = 80;

/** An email as V10 keeps it: trimmed and lowercased. */
const Email = z
  .string('An email is needed.')
  .trim()
  .toLowerCase()
  .max(EMAIL_MAX, `An email is at most ${EMAIL_MAX} characters.`)
  .pipe(z.email('That does not look like an email address.'));

/** A new password: long enough to be hard to guess, nothing else forced. */
const NewPassword = z
  .string('A password is needed.')
  .min(PASSWORD_MIN, `A password needs at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX, `A password is at most ${PASSWORD_MAX} characters.`);

const DisplayName = z
  .string('A name is needed.')
  .trim()
  .min(1, 'A name needs at least one letter.')
  .max(DISPLAY_NAME_MAX, `A name is at most ${DISPLAY_NAME_MAX} characters.`);

/** A code from an invite link: what newToken() makes. */
export const CodeSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'That link is not a BookLife invite.');

/** POST /api/auth/register: with a code to join; without one only to claim a workshop with no owner. */
export const RegisterSchema = z.strictObject({
  displayName: DisplayName,
  email: Email,
  password: NewPassword,
  code: CodeSchema.optional(),
});

/** POST /api/auth/login. The password is only bounded: an old one may be shorter than today's rule. */
export const LoginSchema = z.strictObject({
  email: Email,
  password: z
    .string('A password is needed.')
    .min(1, 'A password is needed.')
    .max(PASSWORD_MAX, 'That password is too long.'),
});

/** POST /api/auth/reset: a reset link's code and the new password. */
export const ResetSchema = z.strictObject({
  code: CodeSchema,
  password: NewPassword,
});

/** POST /api/auth/invite: what a link is for, before its form is shown. */
export const InviteLookupSchema = z.strictObject({ code: CodeSchema });

/** POST /api/family/invites: a join link with a note, or a reset link for one family member. */
export const CreateInviteSchema = z.discriminatedUnion('purpose', [
  z.strictObject({
    purpose: z.literal('join'),
    note: z.string().trim().max(NOTE_MAX, `A note is at most ${NOTE_MAX} characters.`).default(''),
  }),
  z.strictObject({
    purpose: z.literal('reset'),
    accountId: z.uuid('That is not a family member.'),
  }),
]);

export const InviteIdSchema = z.uuid();

export type RegisterInput = z.infer<typeof RegisterSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;
export type ResetInput = z.infer<typeof ResetSchema>;
export type CreateInviteInput = z.infer<typeof CreateInviteSchema>;
