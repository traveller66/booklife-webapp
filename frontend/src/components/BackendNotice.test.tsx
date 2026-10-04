import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { stories } from '../content/site';
import { BackendNotice } from './BackendNotice';

describe('BackendNotice', () => {
  it('explains in the reader’s words and offers to try again', () => {
    const onRetry = vi.fn();
    render(<BackendNotice onRetry={onRetry} />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: stories.unreachable.heading })).toBeInTheDocument();
    expect(screen.getByText(stories.unreachable.text)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: stories.unreachable.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('never mentions ports, hosts or technology', () => {
    render(<BackendNotice onRetry={() => {}} />);
    expect(document.body.textContent).not.toMatch(/localhost|8457|5434|postgres|fetch|json|http/i);
  });
});
