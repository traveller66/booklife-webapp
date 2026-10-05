import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { auth as copy } from '../content/site';
import { fakeApi, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

const signInForm = () => within(screen.getByRole('form', { name: copy.signIn.heading }));
const setUpForm = () => within(screen.getByRole('form', { name: copy.setUp.heading }));
const posts = (api: FakeApi, path: string) => api.calls.filter((c) => c.method === 'POST' && c.url === path);

describe('SignInPage', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  function signedOut(ownerExists = true) {
    api = fakeApi();
    api.signedIn = false;
    api.ownerExists = ownerExists;
  }

  it('signs in and goes back to the page the writer was sent from', async () => {
    signedOut();
    const { router } = renderAt('/sign-in?next=%2Fnotebook');
    expect(screen.getByRole('status')).toHaveTextContent(copy.signIn.checking);
    await screen.findByRole('form', { name: copy.signIn.heading });
    fireEvent.change(signInForm().getByLabelText(copy.fields.email), {
      target: { value: ' Writer@Example.com ' },
    });
    fireEvent.change(signInForm().getByLabelText(copy.fields.password), {
      target: { value: 'a long family password' },
    });
    fireEvent.click(signInForm().getByRole('button', { name: copy.signIn.submit }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/notebook'));
    expect(posts(api, '/api/auth/login')[0]?.body).toEqual({
      // An email field trims what is typed; the server lowercases it.
      email: 'Writer@Example.com',
      password: 'a long family password',
    });
    // Signed in now: the header offers Jot again, not Sign in.
    expect(await screen.findByRole('button', { name: 'Jot' })).toBeInTheDocument();
  });

  it('says a wrong password plainly, keeps the email, and stays', async () => {
    signedOut();
    const { router } = renderAt('/sign-in');
    await screen.findByRole('form', { name: copy.signIn.heading });
    fireEvent.change(signInForm().getByLabelText(copy.fields.email), {
      target: { value: 'writer@example.com' },
    });
    fireEvent.change(signInForm().getByLabelText(copy.fields.password), {
      target: { value: 'not it at all' },
    });
    fireEvent.click(signInForm().getByRole('button', { name: copy.signIn.submit }));
    expect(await signInForm().findByRole('alert')).toHaveTextContent('That email and password do not match.');
    expect(signInForm().getByLabelText(copy.fields.email)).toHaveValue('writer@example.com');
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(signInForm().getByRole('button', { name: copy.signIn.submit })).toBeEnabled();
  });

  it('goes to the shelf by default, and never to another site or another sign-in page', async () => {
    for (const next of [
      '',
      '?next=https%3A%2F%2Fevil.example',
      '?next=%2F%2Fevil.example',
      '?next=%2Fsign-in',
    ]) {
      signedOut();
      const { router, unmount } = renderAt(`/sign-in${next}`);
      await screen.findByRole('form', { name: copy.signIn.heading });
      fireEvent.change(signInForm().getByLabelText(copy.fields.email), {
        target: { value: 'writer@example.com' },
      });
      fireEvent.change(signInForm().getByLabelText(copy.fields.password), {
        target: { value: 'a long family password' },
      });
      fireEvent.click(signInForm().getByRole('button', { name: copy.signIn.submit }));
      await waitFor(() => expect(router.state.location.pathname, next).toBe('/stories'));
      unmount();
      api.restore();
    }
  });

  it('sends someone already signed in straight on', async () => {
    api = fakeApi();
    const { router } = renderAt('/sign-in?next=%2Fgoals');
    await waitFor(() => expect(router.state.location.pathname).toBe('/goals'));
  });

  it('offers to set up a workshop nobody has claimed, and the first account owns it', async () => {
    signedOut(false);
    const { router } = renderAt('/sign-in');
    expect(await screen.findByRole('heading', { level: 1, name: copy.setUp.heading })).toBeInTheDocument();
    expect(screen.getByText(copy.setUp.intro)).toBeInTheDocument();
    fireEvent.change(setUpForm().getByLabelText(copy.fields.displayName), { target: { value: 'Rick' } });
    fireEvent.change(setUpForm().getByLabelText(copy.fields.email), {
      target: { value: 'rick@example.com' },
    });
    fireEvent.change(setUpForm().getByLabelText(copy.fields.newPassword), { target: { value: 'short' } });
    fireEvent.click(setUpForm().getByRole('button', { name: copy.setUp.submit }));
    expect(await setUpForm().findByRole('alert')).toHaveTextContent('at least 10 characters');
    expect(posts(api, '/api/auth/register')).toEqual([]);
    fireEvent.change(setUpForm().getByLabelText(copy.fields.newPassword), {
      target: { value: 'a long family password' },
    });
    fireEvent.click(setUpForm().getByRole('button', { name: copy.setUp.submit }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/stories'));
    expect(posts(api, '/api/auth/register')[0]?.body).toEqual({
      displayName: 'Rick',
      email: 'rick@example.com',
      password: 'a long family password',
    });
    expect(api.account).toMatchObject({ isOwner: true, displayName: 'Rick' });
  });

  it('shows the server’s refusal when setting up, and lets the writer try again', async () => {
    signedOut(false);
    renderAt('/sign-in');
    await screen.findByRole('heading', { level: 1, name: copy.setUp.heading });
    api.failAt('/api/auth/register', {
      status: 400,
      body: { error: 'x', issues: [{ path: 'email', message: 'That email already has an account.' }] },
    });
    fireEvent.change(setUpForm().getByLabelText(copy.fields.displayName), { target: { value: 'Rick' } });
    fireEvent.change(setUpForm().getByLabelText(copy.fields.email), {
      target: { value: 'rick@example.com' },
    });
    fireEvent.change(setUpForm().getByLabelText(copy.fields.newPassword), {
      target: { value: 'a long family password' },
    });
    fireEvent.click(setUpForm().getByRole('button', { name: copy.setUp.submit }));
    expect(await setUpForm().findByRole('alert')).toHaveTextContent('That email already has an account.');
    expect(setUpForm().getByRole('button', { name: copy.setUp.submit })).toBeEnabled();
  });

  it('shows the sign-in form when the workshop cannot be reached, and says so on trying', async () => {
    api = fakeApi();
    api.fail('unreachable');
    renderAt('/sign-in');
    await screen.findByRole('form', { name: copy.signIn.heading });
    fireEvent.change(signInForm().getByLabelText(copy.fields.email), { target: { value: 'a@b.co' } });
    fireEvent.change(signInForm().getByLabelText(copy.fields.password), {
      target: { value: 'whatever words' },
    });
    fireEvent.click(signInForm().getByRole('button', { name: copy.signIn.submit }));
    expect(await signInForm().findByRole('alert')).toHaveTextContent(/out of reach/i);
  });

  it('lets the writer see the password they are typing, signing in or setting up', async () => {
    for (const [ownerExists, form, label] of [
      [true, signInForm, copy.fields.password],
      [false, setUpForm, copy.fields.newPassword],
    ] as const) {
      signedOut(ownerExists);
      const { unmount } = renderAt('/sign-in');
      await screen.findByRole('form');
      const box = form().getByLabelText(label);
      expect(box).toHaveAttribute('type', 'password');
      fireEvent.click(form().getByRole('button', { name: copy.fields.showPassword }));
      expect(box).toHaveAttribute('type', 'text');
      unmount();
      api.restore();
    }
  });

  it('has no axe violations, signing in or setting up', async () => {
    for (const ownerExists of [true, false]) {
      signedOut(ownerExists);
      const { container, unmount } = renderAt('/sign-in');
      await screen.findByRole('form');
      const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
      expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
      unmount();
      api.restore();
    }
  });
});
