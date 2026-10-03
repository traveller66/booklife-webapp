import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import RootLayout, { metadata } from './layout';
import ApiHome from './page';

describe('the API home page', () => {
  it('says the backend is running and links the health check', () => {
    const html = renderToStaticMarkup(<ApiHome />);
    expect(html).toContain('BookLife API');
    expect(html).toContain('The backend is running.');
    expect(html).toContain('href="/api/health"');
    expect(html).toContain('http://localhost:5174');
  });

  it('wraps pages in a plain English document that search engines skip', () => {
    const html = renderToStaticMarkup(
      <RootLayout>
        <p>child</p>
      </RootLayout>,
    );
    expect(html).toMatch(/^<html lang="en">/);
    expect(html).toContain('<p>child</p>');
    expect(metadata).toEqual({ title: 'BookLife API', robots: { index: false, follow: false } });
  });
});
