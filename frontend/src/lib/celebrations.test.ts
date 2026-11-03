import { afterEach, describe, expect, it, vi } from 'vitest';
import { celebrations, type Celebration } from '../content/site';
import { celebrationOn, fingerprint, REPEAT_EVERY } from './celebrations';

/** The SHA-256 of someone@example.com, computed in Node (crypto.createHash). */
const SOMEONE = '72497f475e4f76d0b28f57c73a084ece576d170874eba3ee2609d9afe4b71aab';

const sam: Celebration = {
  emailFingerprint: SOMEONE,
  month: 11,
  day: 3,
  heading: 'Happy Birthday, Sam!',
  text: 'Have a lovely day.',
};

describe('fingerprint', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is the SHA-256 of the address as hex', async () => {
    // The published test vector for "abc".
    expect(await fingerprint('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await fingerprint('someone@example.com')).toBe(SOMEONE);
  });

  it('trims and lower-cases the address first, as sign-in does', async () => {
    expect(await fingerprint('  Someone@Example.COM ')).toBe(SOMEONE);
  });

  it('is null where the browser cannot hash', async () => {
    vi.stubGlobal('crypto', undefined);
    expect(await fingerprint('someone@example.com')).toBeNull();
  });
});

describe('celebrationOn', () => {
  it('finds the birthday for the fingerprint on the day', () => {
    expect(celebrationOn(SOMEONE, new Date(2026, 10, 3, 9, 30), [sam])).toBe(sam);
    expect(celebrationOn(SOMEONE, new Date(2027, 10, 3, 23, 59), [sam])).toBe(sam);
  });

  it('is null on any other day', () => {
    expect(celebrationOn(SOMEONE, new Date(2026, 10, 2, 23, 59), [sam])).toBeNull();
    expect(celebrationOn(SOMEONE, new Date(2026, 10, 4, 0, 0), [sam])).toBeNull();
    expect(celebrationOn(SOMEONE, new Date(2026, 2, 11), [sam])).toBeNull();
  });

  it('is null for anyone else, and for no fingerprint at all', () => {
    expect(celebrationOn('0'.repeat(64), new Date(2026, 10, 3), [sam])).toBeNull();
    expect(celebrationOn(null, new Date(2026, 10, 3), [sam])).toBeNull();
  });

  it('reads the device’s own date, not UTC', () => {
    // Just after local midnight on the 3rd is the 3rd, whatever UTC says.
    expect(celebrationOn(SOMEONE, new Date(2026, 10, 3, 0, 0, 1), [sam])).toBe(sam);
    expect(celebrationOn(SOMEONE, new Date(2026, 10, 2, 23, 59, 59), [sam])).toBeNull();
  });

  it('looks in the site’s own list unless given another', () => {
    expect(celebrationOn(SOMEONE, new Date(2026, 10, 3))).toBeNull();
    expect(celebrationOn(celebrations[0].emailFingerprint, new Date(2026, 10, 3))).toBe(celebrations[0]);
  });
});

describe('the site’s birthdays', () => {
  it('names Natahlia on 3 November, by a fingerprint and not an address', () => {
    expect(celebrations).toHaveLength(1);
    const [natahlia] = celebrations;
    expect(natahlia.month).toBe(11);
    expect(natahlia.day).toBe(3);
    expect(natahlia.emailFingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(natahlia.heading).toContain('Natahlia');
    expect(JSON.stringify(celebrations)).not.toContain('@');
  });

  it('comes back every half hour', () => {
    expect(REPEAT_EVERY).toBe(30 * 60 * 1000);
  });
});
