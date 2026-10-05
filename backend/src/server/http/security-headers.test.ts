import { describe, expect, it } from 'vitest';
import { applySecurityHeaders, SECURITY_HEADERS } from './security-headers';

describe('security headers', () => {
  it('lock the API down: nothing loadable, nothing framed, nothing cached, nothing sniffed', () => {
    expect(SECURITY_HEADERS['Content-Security-Policy']).toBe(
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    expect(SECURITY_HEADERS['X-Frame-Options']).toBe('DENY');
    expect(SECURITY_HEADERS['Cache-Control']).toBe('no-store');
    expect(SECURITY_HEADERS['X-Content-Type-Options']).toBe('nosniff');
    expect(SECURITY_HEADERS['Referrer-Policy']).toBe('no-referrer');
    expect(SECURITY_HEADERS['Strict-Transport-Security']).toBe('max-age=63072000; includeSubDomains');
    expect(SECURITY_HEADERS['Cross-Origin-Resource-Policy']).toBe('same-site');
    expect(SECURITY_HEADERS['Cross-Origin-Opener-Policy']).toBe('same-origin');
    for (const feature of ['camera', 'microphone', 'geolocation', 'payment', 'usb']) {
      expect(SECURITY_HEADERS['Permissions-Policy']).toContain(`${feature}=()`);
    }
  });

  it('leave alone the headers they are told to, and only those', () => {
    const headers = new Headers({ 'Cache-Control': 'private, max-age=60' });
    applySecurityHeaders(headers, ['Cache-Control', 'Content-Security-Policy']);
    expect(headers.get('Cache-Control')).toBe('private, max-age=60');
    expect(headers.get('Content-Security-Policy')).toBeNull();
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headers.get('X-Frame-Options')).toBe('DENY');
  });

  it('are applied to a Headers object, replacing weaker values already set', () => {
    const headers = new Headers({ 'Cache-Control': 'public, max-age=3600', 'X-Custom': 'kept' });
    applySecurityHeaders(headers);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect(headers.get(name)).toBe(value);
    expect(headers.get('X-Custom')).toBe('kept');
  });
});
