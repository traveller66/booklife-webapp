import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';

const words = {
  heading: 'Delete this chapter for good?',
  text: 'Its scenes go with it.',
  cancel: 'Keep it',
  confirm: 'Delete it',
  deleting: 'Deleting…',
};

describe('ConfirmDialog', () => {
  it('is closed until opened, then shows the words and both buttons', () => {
    const { rerender } = render(
      <ConfirmDialog open={false} words={words} busy={false} onCancel={() => {}} onConfirm={() => {}} />,
    );
    const dialog = screen.getByRole('dialog', { hidden: true });
    expect(dialog).not.toHaveAttribute('open');
    rerender(<ConfirmDialog open words={words} busy={false} onCancel={() => {}} onConfirm={() => {}} />);
    expect(dialog).toHaveAttribute('open');
    expect(screen.getByRole('dialog', { name: words.heading })).toHaveTextContent(words.text);
    expect(screen.getByRole('button', { name: words.cancel })).toBeEnabled();
    expect(screen.getByRole('button', { name: words.confirm })).toBeEnabled();
  });

  it('calls back on cancel and on confirm, and closes again when told to', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const { rerender } = render(
      <ConfirmDialog open words={words} busy={false} onCancel={onCancel} onConfirm={onConfirm} />,
    );
    fireEvent.click(screen.getByRole('button', { name: words.cancel }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: words.confirm }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    rerender(
      <ConfirmDialog open={false} words={words} busy={false} onCancel={onCancel} onConfirm={onConfirm} />,
    );
    expect(screen.getByRole('dialog', { hidden: true })).not.toHaveAttribute('open');
  });

  it('treats the dialog closing on its own (Escape) as a cancel', () => {
    const onCancel = vi.fn();
    render(<ConfirmDialog open words={words} busy={false} onCancel={onCancel} onConfirm={() => {}} />);
    fireEvent(screen.getByRole('dialog'), new Event('close'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('disables both buttons and says "deleting" while busy, and refuses Escape then', () => {
    render(<ConfirmDialog open words={words} busy onCancel={() => {}} onConfirm={() => {}} />);
    expect(screen.getByRole('button', { name: words.cancel })).toBeDisabled();
    expect(screen.getByRole('button', { name: words.deleting })).toBeDisabled();
    const cancel = new Event('cancel', { cancelable: true });
    fireEvent(screen.getByRole('dialog'), cancel);
    expect(cancel.defaultPrevented).toBe(true);
  });
});
