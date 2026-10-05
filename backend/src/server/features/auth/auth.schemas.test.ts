import { describe, expect, it } from 'vitest';
import {
  CreateInviteSchema,
  InviteLookupSchema,
  LoginSchema,
  PASSWORD_MAX,
  PASSWORD_MIN,
  RegisterSchema,
  ResetSchema,
} from './auth.schemas';

const CODE = 'Ab3_-'.repeat(8) + 'xyz'; // 43 characters
const UUID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const valid = { displayName: ' Rick ', email: '  Rick@Example.COM ', password: 'correct horse' };

describe('RegisterSchema', () => {
  it('trims the name, keeps the email trimmed and lowercased, and the password exactly as typed', () => {
    expect(RegisterSchema.parse(valid)).toEqual({
      displayName: 'Rick',
      email: 'rick@example.com',
      password: 'correct horse',
    });
    expect(RegisterSchema.parse({ ...valid, password: '  spaced out  ' }).password).toBe('  spaced out  ');
    expect(RegisterSchema.parse({ ...valid, code: CODE }).code).toBe(CODE);
  });

  it('holds a password to at least ten characters and at most two hundred', () => {
    expect(RegisterSchema.safeParse({ ...valid, password: 'x'.repeat(PASSWORD_MIN) }).success).toBe(true);
    expect(RegisterSchema.safeParse({ ...valid, password: 'x'.repeat(PASSWORD_MIN - 1) }).success).toBe(
      false,
    );
    expect(RegisterSchema.safeParse({ ...valid, password: 'x'.repeat(PASSWORD_MAX + 1) }).success).toBe(
      false,
    );
    expect(RegisterSchema.safeParse({ ...valid, password: 'x'.repeat(10_000) }).success).toBe(false);
  });

  it('refuses what is not an email, an empty name, a code of the wrong shape, and unknown keys', () => {
    for (const email of [
      '',
      'rick',
      'rick@',
      '@example.com',
      'a b@example.com',
      `${'x'.repeat(250)}@x.co`,
      7,
      null,
    ]) {
      expect(RegisterSchema.safeParse({ ...valid, email }).success, String(email)).toBe(false);
    }
    expect(RegisterSchema.safeParse({ ...valid, displayName: '   ' }).success).toBe(false);
    expect(RegisterSchema.safeParse({ ...valid, displayName: 'x'.repeat(81) }).success).toBe(false);
    for (const code of [
      '',
      'short',
      `${CODE}x`,
      `${CODE.slice(0, 42)}!`,
      '../../etc/passwd',
      "' OR 1=1 --",
    ]) {
      expect(RegisterSchema.safeParse({ ...valid, code }).success, code).toBe(false);
    }
    for (const key of ['isOwner', 'accountId', 'passwordHash', '__proto__']) {
      expect(RegisterSchema.safeParse({ ...valid, [key]: true }).success, key).toBe(false);
    }
  });

  it('keeps hostile names as plain text', () => {
    for (const name of ["Robert'); DROP TABLE accounts; --", '<script>alert(1)</script>', 'ünïcödé 🦋']) {
      expect(RegisterSchema.parse({ ...valid, displayName: name }).displayName).toBe(name);
    }
  });
});

describe('LoginSchema', () => {
  it('takes an email and any password up to the limit, even one shorter than today’s rule', () => {
    expect(LoginSchema.parse({ email: ' A@B.co ', password: 'short' })).toEqual({
      email: 'a@b.co',
      password: 'short',
    });
    expect(LoginSchema.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false);
    expect(LoginSchema.safeParse({ email: 'a@b.co', password: 'x'.repeat(10_000) }).success).toBe(false);
    expect(LoginSchema.safeParse({ email: 'a@b.co' }).success).toBe(false);
    expect(LoginSchema.safeParse({ email: 'a@b.co', password: 'x', remember: true }).success).toBe(false);
  });
});

describe('ResetSchema and InviteLookupSchema', () => {
  it('take a code of the right shape, and a new password by the same rule as joining', () => {
    expect(ResetSchema.parse({ code: CODE, password: 'a new long one' })).toEqual({
      code: CODE,
      password: 'a new long one',
    });
    expect(ResetSchema.safeParse({ code: CODE, password: 'short' }).success).toBe(false);
    expect(ResetSchema.safeParse({ code: 'nope', password: 'a new long one' }).success).toBe(false);
    expect(InviteLookupSchema.parse({ code: CODE })).toEqual({ code: CODE });
    expect(InviteLookupSchema.safeParse({ code: CODE, extra: 1 }).success).toBe(false);
  });
});

describe('CreateInviteSchema', () => {
  it('takes a join link with a trimmed note (none by default), or a reset link for one person', () => {
    expect(CreateInviteSchema.parse({ purpose: 'join' })).toEqual({ purpose: 'join', note: '' });
    expect(CreateInviteSchema.parse({ purpose: 'join', note: ' for Mum ' })).toEqual({
      purpose: 'join',
      note: 'for Mum',
    });
    expect(CreateInviteSchema.parse({ purpose: 'reset', accountId: UUID })).toEqual({
      purpose: 'reset',
      accountId: UUID,
    });
  });

  it('refuses anything else', () => {
    for (const body of [
      {},
      { purpose: 'admin' },
      { purpose: 'join', note: 'x'.repeat(81) },
      { purpose: 'join', accountId: UUID },
      { purpose: 'reset' },
      { purpose: 'reset', accountId: 'Mum' },
      { purpose: 'reset', accountId: UUID, note: 'x' },
    ]) {
      expect(CreateInviteSchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });
});
