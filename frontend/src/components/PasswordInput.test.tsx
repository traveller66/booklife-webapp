import { fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { auth as copy } from '../content/site';
import { PasswordInput } from './PasswordInput';

function renderInForm(onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault())) {
  const utils = render(
    <form aria-label="Sign in" onSubmit={onSubmit}>
      <label htmlFor="pw">Password</label>
      <PasswordInput id="pw" defaultValue="a long family password" autoComplete="current-password" />
    </form>,
  );
  return {
    ...utils,
    onSubmit,
    box: screen.getByLabelText('Password') as HTMLInputElement,
    eye: screen.getByRole('button', { name: copy.fields.showPassword }),
  };
}

describe('PasswordInput', () => {
  it('starts hidden, with the eye button off', () => {
    const { box, eye } = renderInForm();
    expect(box).toHaveAttribute('type', 'password');
    expect(box).toHaveClass('input');
    expect(box).toHaveAttribute('autocomplete', 'current-password');
    expect(eye).toHaveAttribute('aria-pressed', 'false');
    expect(eye).toHaveAttribute('aria-controls', 'pw');
    expect(eye).toHaveAttribute('type', 'button');
  });

  it('shows the password, then hides it again, keeping what was typed', () => {
    const { box, eye } = renderInForm();
    fireEvent.click(eye);
    expect(box).toHaveAttribute('type', 'text');
    expect(eye).toHaveAttribute('aria-pressed', 'true');
    expect(box).toHaveValue('a long family password');
    fireEvent.click(eye);
    expect(box).toHaveAttribute('type', 'password');
    expect(eye).toHaveAttribute('aria-pressed', 'false');
    expect(box).toHaveValue('a long family password');
  });

  it('never submits the form itself', () => {
    const { eye, onSubmit } = renderInForm();
    fireEvent.click(eye);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('hides the password again when the form is submitted, so the browser can save it', () => {
    const { box, eye, onSubmit } = renderInForm();
    fireEvent.click(eye);
    expect(box).toHaveAttribute('type', 'text');
    fireEvent.submit(screen.getByRole('form', { name: 'Sign in' }));
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(box).toHaveAttribute('type', 'password');
    expect(eye).toHaveAttribute('aria-pressed', 'false');
  });

  it('stops listening to the form once it is gone', () => {
    const { unmount } = renderInForm();
    const form = screen.getByRole('form', { name: 'Sign in' });
    const removed = vi.spyOn(form, 'removeEventListener');
    unmount();
    expect(removed).toHaveBeenCalledWith('submit', expect.any(Function));
  });

  it('works outside a form too', () => {
    render(
      <>
        <label htmlFor="loose">Password</label>
        <PasswordInput id="loose" />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: copy.fields.showPassword }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
  });

  it('keeps a shown password away from spelling and autocorrect', () => {
    const { box, eye } = renderInForm();
    fireEvent.click(eye);
    expect(box).toHaveAttribute('spellcheck', 'false');
    expect(box).toHaveAttribute('autocapitalize', 'none');
    expect(box).toHaveAttribute('autocorrect', 'off');
  });

  it('has no axe violations, hidden or shown', async () => {
    const { container, eye } = renderInForm();
    const run = async () =>
      (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations.map(
        (v) => `${v.id}: ${v.help}`,
      );
    expect(await run()).toEqual([]);
    fireEvent.click(eye);
    expect(await run()).toEqual([]);
  });
});
