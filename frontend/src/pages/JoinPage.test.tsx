import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { auth as copy } from '../content/site';
import { fakeApi, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

const JOIN = 'j'.repeat(43);
const RESET = 'r'.repeat(43);
const form = () => within(screen.getByRole('form', { name: copy.join.heading }));

describe('JoinPage', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  function invited() {
    api = fakeApi();
    api.signedIn = false;
    api.codes[JOIN] = {
      purpose: 'join',
      fromName: 'Rick',
      forName: null,
      expiresAt: '2026-10-12T00:00:00.000Z',
    };
    api.codes[RESET] = {
      purpose: 'reset',
      fromName: 'Rick',
      forName: 'Mum',
      expiresAt: '2026-10-12T00:00:00.000Z',
    };
  }

  it('says who sent the invite, makes the account with its code, and opens the new shelf', async () => {
    invited();
    const { router } = renderAt(`/join#${JOIN}`);
    expect(screen.getByRole('status')).toHaveTextContent(copy.join.checking);
    expect(await screen.findByRole('heading', { level: 1, name: copy.join.heading })).toBeInTheDocument();
    expect(screen.getByText('Rick')).toBeInTheDocument();
    expect(api.calls).toContainEqual({ method: 'POST', url: '/api/auth/invite', body: { code: JOIN } });
    fireEvent.change(form().getByLabelText(copy.fields.displayName), { target: { value: 'Mum' } });
    fireEvent.change(form().getByLabelText(copy.fields.email), { target: { value: 'mum@example.com' } });
    fireEvent.change(form().getByLabelText(copy.fields.newPassword), {
      target: { value: 'mums long password' },
    });
    fireEvent.click(form().getByRole('button', { name: copy.join.submit }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/stories'));
    expect(api.calls).toContainEqual({
      method: 'POST',
      url: '/api/auth/register',
      body: { displayName: 'Mum', email: 'mum@example.com', password: 'mums long password', code: JOIN },
    });
    expect(api.account).toMatchObject({ displayName: 'Mum', isOwner: false });
    // The code never went into an address.
    expect(api.calls.some((c) => c.url.includes(JOIN))).toBe(false);
  });

  it('refuses a short password before sending, and shows the server’s refusal', async () => {
    invited();
    renderAt(`/join#${JOIN}`);
    await screen.findByRole('heading', { level: 1, name: copy.join.heading });
    fireEvent.change(form().getByLabelText(copy.fields.displayName), { target: { value: 'Mum' } });
    fireEvent.change(form().getByLabelText(copy.fields.email), { target: { value: 'mum@example.com' } });
    fireEvent.change(form().getByLabelText(copy.fields.newPassword), { target: { value: 'short' } });
    fireEvent.click(form().getByRole('button', { name: copy.join.submit }));
    expect(await form().findByRole('alert')).toHaveTextContent('at least 10 characters');
    expect(api.calls.filter((c) => c.url === '/api/auth/register')).toEqual([]);
    delete api.codes[JOIN]; // spent meanwhile, on another device
    fireEvent.change(form().getByLabelText(copy.fields.newPassword), {
      target: { value: 'mums long password' },
    });
    fireEvent.click(form().getByRole('button', { name: copy.join.submit }));
    expect(await form().findByRole('alert')).toHaveTextContent('Ask for a new one.');
  });

  it('says a link will not work when it is used, made up, or cut short, with the way to sign in', async () => {
    for (const hash of ['#' + 'x'.repeat(43), '', '#short', '#<script>']) {
      invited();
      const { unmount } = renderAt(`/join${hash}`);
      expect(
        await screen.findByRole('heading', { level: 1, name: copy.spent.heading }),
        hash,
      ).toBeInTheDocument();
      expect(
        screen.getByText(hash.length === 44 ? /Ask for a new one/ : copy.join.noCode),
      ).toBeInTheDocument();
      expect(screen.getAllByRole('link', { name: copy.spent.signIn })[0]).toHaveAttribute('href', '/sign-in');
      unmount();
      api.restore();
    }
  });

  it('sends a reset link that arrived here on to the reset page', async () => {
    invited();
    const { router } = renderAt(`/join#${RESET}`);
    await waitFor(() => expect(router.state.location.pathname).toBe('/reset'));
    expect(router.state.location.hash).toBe(`#${RESET}`);
  });

  it('has no axe violations with the form shown', async () => {
    invited();
    const { container } = renderAt(`/join#${JOIN}`);
    await screen.findByRole('heading', { level: 1, name: copy.join.heading });
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
