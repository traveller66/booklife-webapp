/**
 * A small in-memory rate limiter: each client address gets a bucket of
 * tokens that refills steadily; a request spends one; an empty bucket means
 * "slow down" (429). Enough for one server and low traffic, which is what
 * BookLife has. If it ever runs on more than one server, the buckets move
 * to Postgres or a shared cache and this interface stays.
 *
 * Pure apart from the clock, which is injectable for tests.
 */

export interface RateLimiterOptions {
  /** Requests allowed per minute from one client, steady state. */
  perMinute: number;
  /** How many requests a quiet client may make in a burst. Defaults to perMinute. */
  burst?: number;
  /** Clock in milliseconds. Defaults to Date.now. */
  now?: () => number;
  /** Buckets idle longer than this are forgotten, so memory stays bounded. */
  idleMs?: number;
}

export interface RateDecision {
  allowed: boolean;
  /** Requests the client may still make right now. */
  remaining: number;
  /** Seconds until one more request is allowed, when refused. */
  retryAfterSeconds: number;
}

interface Bucket {
  tokens: number;
  updatedAt: number;
}

export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly capacity: number;
  private readonly refillPerMs: number;
  private readonly now: () => number;
  private readonly idleMs: number;
  private lastSweep = 0;

  constructor(options: RateLimiterOptions) {
    if (!Number.isFinite(options.perMinute) || options.perMinute <= 0) {
      throw new Error('perMinute must be a positive number');
    }
    this.capacity = options.burst ?? options.perMinute;
    this.refillPerMs = options.perMinute / 60_000;
    this.now = options.now ?? Date.now;
    this.idleMs = options.idleMs ?? 10 * 60_000;
  }

  /** Spends one token for `key` (usually a client address) if one is available. */
  hit(key: string): RateDecision {
    const now = this.now();
    this.sweep(now);
    const bucket = this.buckets.get(key) ?? { tokens: this.capacity, updatedAt: now };
    bucket.tokens = Math.min(this.capacity, bucket.tokens + (now - bucket.updatedAt) * this.refillPerMs);
    bucket.updatedAt = now;
    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      this.buckets.set(key, bucket);
      return { allowed: true, remaining: Math.floor(bucket.tokens), retryAfterSeconds: 0 };
    }
    this.buckets.set(key, bucket);
    const waitMs = (1 - bucket.tokens) / this.refillPerMs;
    return { allowed: false, remaining: 0, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
  }

  /** How many clients are being tracked. For tests and health. */
  get size(): number {
    return this.buckets.size;
  }

  /** Drops buckets nobody has used for a while. Runs at most once a minute. */
  private sweep(now: number): void {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [key, bucket] of this.buckets) {
      if (now - bucket.updatedAt > this.idleMs) this.buckets.delete(key);
    }
  }
}

/**
 * The client's address, as the proxy in front of us reports it. Hosts put
 * the real address first in X-Forwarded-For; without a proxy there is no
 * header and every caller shares one bucket, which is fine on a laptop.
 */
export function clientKey(headers: Pick<Headers, 'get'>): string {
  const forwarded = headers.get('x-forwarded-for');
  const first = forwarded?.split(',')[0]?.trim();
  return first && first.length <= 64 ? first : 'local';
}
