import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stories } from '../content/site';
import { BackendNotice, WAKE_RETRY_MS } from './BackendNotice';

describe('BackendNotice', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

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

  it('does not try again by itself unless asked to', () => {
    const onRetry = vi.fn();
    render(<BackendNotice onRetry={onRetry} />);
    expect(screen.queryByText(stories.unreachable.waking)).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(WAKE_RETRY_MS * 2);
    });
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('with autoRetry, says it will try again, then tries once after the wait', () => {
    const onRetry = vi.fn();
    render(<BackendNotice onRetry={onRetry} autoRetry />);
    expect(screen.getByText(stories.unreachable.waking)).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(WAKE_RETRY_MS - 1);
    });
    expect(onRetry).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(stories.unreachable.waking)).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(WAKE_RETRY_MS * 3);
    });
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('pressing the button cancels the wait, and leaving the page cancels the timer', () => {
    const onRetry = vi.fn();
    const { unmount } = render(<BackendNotice onRetry={onRetry} autoRetry />);
    fireEvent.click(screen.getByRole('button', { name: stories.unreachable.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(stories.unreachable.waking)).not.toBeInTheDocument();
    unmount();
    act(() => {
      vi.advanceTimersByTime(WAKE_RETRY_MS * 2);
    });
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
