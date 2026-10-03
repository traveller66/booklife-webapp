import { describe, expect, it } from 'vitest';
import { clientKey, RateLimiter } from './rate-limit';

function clock(start = 0) {
  let t = start;
  return { now: () => t, tick: (ms: number) => (t += ms) };
}

describe('RateLimiter', () => {
  it('allows a burst up to the limit, then refuses', () => {
    const c = clock();
    const limiter = new RateLimiter({ perMinute: 3, now: c.now });
    expect(limiter.hit('a')).toEqual({ allowed: true, remaining: 2, retryAfterSeconds: 0 });
    expect(limiter.hit('a').allowed).toBe(true);
    expect(limiter.hit('a')).toEqual({ allowed: true, remaining: 0, retryAfterSeconds: 0 });
    const refused = limiter.hit('a');
    expect(refused.allowed).toBe(false);
    expect(refused.remaining).toBe(0);
    expect(refused.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it('refills steadily: 60 per minute is one a second', () => {
    const c = clock();
    const limiter = new RateLimiter({ perMinute: 60, burst: 1, now: c.now });
    expect(limiter.hit('a').allowed).toBe(true);
    expect(limiter.hit('a').allowed).toBe(false);
    c.tick(999);
    expect(limiter.hit('a').allowed).toBe(false);
    c.tick(1);
    expect(limiter.hit('a').allowed).toBe(true);
  });

  it('tells a refused client how long to wait, rounded up to whole seconds', () => {
    const c = clock();
    const limiter = new RateLimiter({ perMinute: 6, burst: 1, now: c.now }); // one per 10 s
    limiter.hit('a');
    expect(limiter.hit('a').retryAfterSeconds).toBe(10);
    c.tick(4000);
    expect(limiter.hit('a').retryAfterSeconds).toBe(6);
  });

  it('never stores more than the burst, however long a client is quiet', () => {
    const c = clock();
    const limiter = new RateLimiter({ perMinute: 60, burst: 2, now: c.now });
    c.tick(60 * 60_000);
    expect(limiter.hit('a').remaining).toBe(1);
    expect(limiter.hit('a').remaining).toBe(0);
    expect(limiter.hit('a').allowed).toBe(false);
  });

  it('keeps clients apart', () => {
    const c = clock();
    const limiter = new RateLimiter({ perMinute: 1, burst: 1, now: c.now });
    expect(limiter.hit('a').allowed).toBe(true);
    expect(limiter.hit('b').allowed).toBe(true);
    expect(limiter.hit('a').allowed).toBe(false);
  });

  it('forgets idle clients so memory stays bounded', () => {
    const c = clock();
    const limiter = new RateLimiter({ perMinute: 60, now: c.now, idleMs: 5 * 60_000 });
    limiter.hit('old');
    expect(limiter.size).toBe(1);
    c.tick(6 * 60_000);
    limiter.hit('new'); // a sweep runs on the first hit at least a minute after the last sweep
    expect(limiter.size).toBe(1);
  });

  it('refuses a nonsense limit', () => {
    expect(() => new RateLimiter({ perMinute: 0 })).toThrow(/positive/);
    expect(() => new RateLimiter({ perMinute: Number.NaN })).toThrow(/positive/);
  });

  it('uses the real clock when none is given', () => {
    expect(new RateLimiter({ perMinute: 10 }).hit('x').allowed).toBe(true);
  });
});

describe('clientKey', () => {
  it('takes the first address a proxy reports', () => {
    expect(clientKey(new Headers({ 'x-forwarded-for': '203.0.113.9, 10.0.0.2' }))).toBe('203.0.113.9');
    expect(clientKey(new Headers({ 'x-forwarded-for': ' 2001:db8::1 ' }))).toBe('2001:db8::1');
  });

  it('shares one bucket without a proxy, and refuses an absurdly long value', () => {
    expect(clientKey(new Headers())).toBe('local');
    expect(clientKey(new Headers({ 'x-forwarded-for': 'x'.repeat(65) }))).toBe('local');
    expect(clientKey(new Headers({ 'x-forwarded-for': '' }))).toBe('local');
  });
});
