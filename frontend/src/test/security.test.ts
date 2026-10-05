import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full) : [full];
  });
}

/** Parses a CSP string into { directive: [sources] }. */
function parseCsp(value: string): Record<string, string[]> {
  return Object.fromEntries(
    value
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [name, ...sources] = part.split(/\s+/);
        return [name, sources];
      }),
  );
}

describe('hosting headers (vercel.json)', () => {
  const config = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')) as {
    rewrites: Array<{ source: string; destination: string }>;
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  };
  const rule = config.headers.find((h) => h.source === '/(.*)');
  const header = (key: string) => rule?.headers.find((h) => h.key === key)?.value;

  it('applies one header rule to every path', () => {
    expect(rule).toBeDefined();
  });

  it('forwards /api/* to the hosted backend, then serves index.html for every other path', () => {
    expect(config.rewrites).toEqual([
      { source: '/api/:path*', destination: 'https://booklife-api.onrender.com/api/:path*' },
      { source: '/(.*)', destination: '/index.html' },
    ]);
  });

  it('forwards the API to one https address of our own, and nothing else leaves the site', () => {
    const [api] = config.rewrites;
    expect(api?.destination).toMatch(/^https:\/\/booklife-api\.onrender\.com\/api\//);
    expect(config.rewrites.filter((r) => /^https?:/.test(r.destination))).toHaveLength(1);
  });

  it('sets a Content-Security-Policy that allows only the site itself', () => {
    const csp = parseCsp(header('Content-Security-Policy') ?? '');
    expect(csp['default-src']).toEqual(["'self'"]);
    expect(csp['script-src']).toEqual(["'self'"]);
    expect(csp['style-src']).toEqual(["'self'"]);
    expect(csp['font-src']).toEqual(["'self'"]);
    expect(csp['connect-src']).toEqual(["'self'"]);
    // blob: is a picture chosen in Art Grab, shown from the browser's own memory before it is sent.
    expect(csp['img-src']).toEqual(["'self'", 'data:', 'blob:']);
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp['base-uri']).toEqual(["'self'"]);
    expect(csp['form-action']).toEqual(["'self'"]);
    expect(csp['frame-ancestors']).toEqual(["'none'"]);
    expect(csp).toHaveProperty('upgrade-insecure-requests');
  });

  it('never allows inline or remote scripts', () => {
    const value = header('Content-Security-Policy') ?? '';
    expect(value).not.toMatch(/unsafe-inline|unsafe-eval|https?:|\*/);
  });

  it('forces HTTPS for two years, including subdomains', () => {
    expect(header('Strict-Transport-Security')).toBe('max-age=63072000; includeSubDomains');
  });

  it('stops sniffing, framing and leaky referrers', () => {
    expect(header('X-Content-Type-Options')).toBe('nosniff');
    expect(header('X-Frame-Options')).toBe('DENY');
    expect(header('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(header('Cross-Origin-Opener-Policy')).toBe('same-origin');
  });

  it('turns off browser features the site never uses', () => {
    const policy = header('Permissions-Policy') ?? '';
    for (const feature of ['camera', 'microphone', 'geolocation', 'payment', 'usb']) {
      expect(policy).toContain(`${feature}=()`);
    }
  });
});

describe('the page itself', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');

  it('loads nothing from another origin: no remote scripts, styles, fonts or preconnects', () => {
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/<link[^>]+preconnect/);
  });

  it('has no inline script, so the strict CSP can hold', () => {
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>[^<]*\S[^<]*<\/script>/);
  });

  it('declares the viewport and the language', () => {
    expect(html).toMatch(/<html lang="en">/);
    expect(html).toMatch(/name="viewport"/);
  });

  it('preloads only images that exist, from the site itself', () => {
    const preloads = [...html.matchAll(/<link[^>]*rel="preload"[^>]*>/g)].map((m) => m[0]);
    expect(preloads.length).toBeGreaterThanOrEqual(2);
    for (const tag of preloads) {
      expect(tag).toMatch(/as="image"/);
      const srcset = /imagesrcset="([^"]+)"/.exec(tag)![1];
      for (const url of srcset.split(',').map((s) => s.trim().split(' ')[0])) {
        expect(url, url).toMatch(/^\/forest\//);
        expect(existsSync(join(root, 'public', url)), url).toBe(true);
      }
    }
  });
});

describe('the source', () => {
  const sources = filesUnder(join(root, 'src')).filter(
    (f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('security.test.ts'),
  );

  it('never injects raw HTML', () => {
    for (const file of sources) {
      expect(readFileSync(file, 'utf8'), file).not.toContain('dangerouslySetInnerHTML');
    }
  });

  it('never uses eval, new Function or document.write', () => {
    for (const file of sources) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/\beval\(|new Function\(|document\.write\(/);
    }
  });

  it('opens no external links without rel="noopener"', () => {
    for (const file of sources) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(/target="_blank"[^>]*/g)) {
        expect(match[0], file).toContain('noopener');
      }
    }
  });

  // Phase 1 forbade network calls altogether. Phase 2 (My Stories) retired
  // that rule on purpose and replaced it with these two: one door, and it
  // only opens onto the site's own API.
  it('talks to the network from one file only, lib/api.ts', () => {
    const others = sources.filter((f) => !/\.test\.tsx?$/.test(f) && !/[\\/]lib[\\/]api\.ts$/.test(f));
    expect(others.length).toBeGreaterThan(10);
    for (const file of others) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket\(|sendBeacon/);
    }
  });

  it('and that file only ever calls relative /api/ addresses on the site itself', () => {
    const api = readFileSync(join(root, 'src', 'lib', 'api.ts'), 'utf8');
    expect(api).toMatch(/\bfetch\(/);
    expect(api).not.toMatch(/https?:\/\//);
    expect(api).toMatch(/startsWith\('\/api\/'\)/);
    expect(api).toMatch(/credentials: 'same-origin'/);
    for (const file of sources.filter((f) => !/\.test\.tsx?$/.test(f))) {
      for (const match of readFileSync(file, 'utf8').matchAll(/\bapi(?:<[^>]*>)?\(\s*([`'"])([^`'"]*)\1/g)) {
        expect(match[2], `${file}: ${match[0]}`).toMatch(/^\/api\//);
      }
    }
  });
});
