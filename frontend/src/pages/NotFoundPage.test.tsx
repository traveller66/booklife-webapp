import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderAt } from '../test/render';

describe('NotFoundPage', () => {
  it('tells the reader kindly and offers the way home', () => {
    renderAt('/this/does/not/exist');
    expect(screen.getByText(/page not found/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: /fluttered off/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to the garden/i })).toHaveAttribute('href', '/');
  });

  it('never echoes the bad address back into the page', () => {
    renderAt('/<script>alert(1)</script>');
    expect(document.querySelector('script')).toBeNull();
    expect(document.body.textContent).not.toContain('alert(1)');
  });
});
