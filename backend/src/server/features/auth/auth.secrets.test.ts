import { describe, expect, it } from 'vitest';
import {
  digest,
  DUMMY_HASH,
  hashPassword,
  newToken,
  SCRYPT,
  TOKEN_SHAPE,
  verifyPassword,
} from './auth.secrets';

describe('tokens', () => {
  it('are 43 characters of base64url, and never the same twice', () => {
    const tokens = new Set(Array.from({ length: 200 }, newToken));
    expect(tokens.size).toBe(200);
    for (const token of tokens) expect(token).toMatch(TOKEN_SHAPE);
  });

  it('are stored as their SHA-256 in hex, the same every time', () => {
    expect(digest('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(digest('abc')).toBe(digest('abc'));
    expect(digest('abd')).not.toBe(digest('abc'));
  });
});

describe('passwords', () => {
  it('are hashed with scrypt in BookLife’s own shape, salted afresh each time', async () => {
    const one = await hashPassword('correct horse battery staple');
    const two = await hashPassword('correct horse battery staple');
    expect(one).toMatch(/^scrypt\$32768\$8\$1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/);
    expect(one).not.toBe(two);
    expect(SCRYPT).toEqual({ N: 32768, r: 8, p: 1 });
  });

  it('match only the password they were made from', async () => {
    const stored = await hashPassword('correct horse battery staple');
    expect(await verifyPassword('correct horse battery staple', stored)).toBe(true);
    for (const wrong of [
      'correct horse battery stapl',
      'Correct horse battery staple',
      '',
      ' correct horse battery staple',
    ])
      expect(await verifyPassword(wrong, stored), wrong).toBe(false);
  });

  it('treat a word typed in either Unicode form as the same word', async () => {
    const stored = await hashPassword('café au lait!!'.normalize('NFC'));
    expect(await verifyPassword('café au lait!!'.normalize('NFD'), stored)).toBe(true);
  });

  it('take anything a person can type, up to the limit, and hostile text as text', async () => {
    for (const password of [
      '🦋'.repeat(50),
      "'; DROP TABLE accounts; --",
      'x'.repeat(200),
      '\u0000\u0001 null bytes',
    ]) {
      expect(await verifyPassword(password, await hashPassword(password))).toBe(true);
    }
  });

  it('match nothing for a stored value in another shape or with a cost out of bounds, without trying it', async () => {
    const good = await hashPassword('correct horse battery staple');
    const [, , , , salt, key] = good.split('$');
    for (const stored of [
      '',
      'plaintext',
      `bcrypt$32768$8$1$${salt}$${key}`,
      `scrypt$1048576$8$1$${salt}$${key}`, // 2^20: a gigabyte
      `scrypt$32769$8$1$${salt}$${key}`, // not a power of two
      `scrypt$32768$64$1$${salt}$${key}`,
      `scrypt$32768$8$9$${salt}$${key}`,
      `scrypt$32768$8$1$${salt}$${key!.slice(0, 10)}`, // a key of the wrong length
    ]) {
      expect(await verifyPassword('correct horse battery staple', stored), stored.slice(0, 20)).toBe(false);
    }
  });

  it('keeps a dummy hash that nobody’s password matches, at the real cost', async () => {
    expect(DUMMY_HASH.startsWith(`scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$`)).toBe(true);
    expect(await verifyPassword('', DUMMY_HASH)).toBe(false);
    expect(await verifyPassword('correct horse battery staple', DUMMY_HASH)).toBe(false);
  });
});
