import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { auth as copy } from '../content/site';
import { fakeApi, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

const JOIN = 'j'.repeat(43);
const RESET = 'r'.repeat(43);
const form = () => within(screen.getByRole('form', { name: copy.reset.heading }));

describe('ResetPage', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  function linked() {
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

  it('names whose password it sets, sets it with the code, and goes in', async () => {
    linked();
    const { router } = renderAt(`/reset#${RESET}`);
    expect(screen.getByRole('status')).toHaveTextContent(copy.reset.checking);
    expect(await screen.findByRole('heading', { level: 1, name: copy.reset.heading })).toBeInTheDocument();
    expect(screen.getByText('Mum')).toBeInTheDocument();
    expect(screen.getByText(copy.reset.after, { exact: false })).toBeInTheDocument();
    fireEvent.change(form().getByLabelText(copy.fields.newPassword), { target: { value: 'short' } });
    fireEvent.click(form().getByRole('button', { name: copy.reset.submit }));
    expect(await form().findByRole('alert')).toHaveTextContent('at least 10 characters');
    fireEvent.change(form().getByLabelText(copy.fields.newPassword), {
      target: { value: 'a brand new password' },
    });
    fireEvent.click(form().getByRole('button', { name: copy.reset.submit }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/stories'));
    expect(api.calls).toContainEqual({
      method: 'POST',
      url: '/api/auth/reset',
      body: { code: RESET, password: 'a brand new password' },
    });
    expect(api.password).toBe('a brand new password');
  });

  it('shows the server’s refusal and stays', async () => {
    linked();
    const { router } = renderAt(`/reset#${RESET}`);
    await screen.findByRole('heading', { level: 1, name: copy.reset.heading });
    delete api.codes[RESET];
    fireEvent.change(form().getByLabelText(copy.fields.newPassword), {
      target: { value: 'a brand new password' },
    });
    fireEvent.click(form().getByRole('button', { name: copy.reset.submit }));
    expect(await form().findByRole('alert')).toHaveTextContent('Ask for a new one.');
    expect(router.state.location.pathname).toBe('/reset');
  });

  it('says a link will not work when it is used or cut short', async () => {
    for (const hash of ['#' + 'x'.repeat(43), '']) {
      linked();
      const { unmount } = renderAt(`/reset${hash}`);
      expect(await screen.findByRole('heading', { level: 1, name: copy.spent.heading })).toBeInTheDocument();
      if (!hash) expect(screen.getByText(copy.reset.noCode)).toBeInTheDocument();
      unmount();
      api.restore();
    }
  });

  it('sends a join link that arrived here on to the join page', async () => {
    linked();
    const { router } = renderAt(`/reset#${JOIN}`);
    await waitFor(() => expect(router.state.location.pathname).toBe('/join'));
  });

  it('has no axe violations with the form shown', async () => {
    linked();
    const { container } = renderAt(`/reset#${RESET}`);
    await screen.findByRole('heading', { level: 1, name: copy.reset.heading });
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
