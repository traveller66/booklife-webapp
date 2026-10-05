import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { stories } from '../content/site';
import { fakeApi, type FakeApi } from '../test/fake-api';
import { useStoriesTitle } from './account-context';
import { AccountProvider } from './AccountProvider';
import { YourName } from './YourName';

const copy = stories.you;

function Title() {
  return <h1>{useStoriesTitle()}</h1>;
}

function renderIt() {
  return render(
    <AccountProvider>
      <Title />
      <YourName />
    </AccountProvider>,
  );
}

describe('YourName', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  it('invites a name while the account still has the seeded one, and renames the shelf on save', async () => {
    api = fakeApi([]);
    renderIt();
    expect(await screen.findByText(copy.unnamed)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('My Stories');
    fireEvent.click(screen.getByRole('button', { name: copy.set }));
    const input = screen.getByLabelText(copy.label);
    expect(input).toHaveValue('');
    fireEvent.change(input, { target: { value: '  Natahlia ' } });
    fireEvent.click(screen.getByRole('button', { name: copy.save }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Natahlia’s Stories'),
    );
    expect(screen.getByText(`${copy.writingAs} Natahlia.`)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(copy.saved);
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: '/api/account',
      body: { displayName: 'Natahlia' },
    });
    expect(api.account.displayName).toBe('Natahlia');
  });

  it('offers to change a name already given, starting from it, and can be cancelled', async () => {
    api = fakeApi([]);
    api.account.displayName = 'Natahlia';
    renderIt();
    expect(await screen.findByText(`${copy.writingAs} Natahlia.`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: copy.change }));
    expect(screen.getByLabelText(copy.label)).toHaveValue('Natahlia');
    fireEvent.click(screen.getByRole('button', { name: copy.cancel }));
    expect(screen.queryByLabelText(copy.label)).not.toBeInTheDocument();
    expect(api.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
  });

  it('refuses a blank name locally, and shows the server’s refusal otherwise', async () => {
    api = fakeApi([]);
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: copy.set }));
    fireEvent.change(screen.getByLabelText(copy.label), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: copy.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.needed);
    expect(api.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
    api.fail({
      status: 400,
      body: { error: 'Refused.', issues: [{ path: 'displayName', message: 'Too long.' }] },
    });
    fireEvent.change(screen.getByLabelText(copy.label), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: copy.save }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Too long.'));
  });

  it('shows nothing while the account has not loaded, and keeps a hostile name as text', async () => {
    api = fakeApi([]);
    api.fail('unreachable');
    const { unmount } = renderIt();
    expect(screen.queryByText(copy.unnamed)).not.toBeInTheDocument();
    unmount();
    api.restore();
    api = fakeApi([]);
    api.account.displayName = '<b>x</b>';
    renderIt();
    expect(await screen.findByText(`${copy.writingAs} <b>x</b>.`)).toBeInTheDocument();
    expect(document.querySelector('b')).toBeNull();
  });

  it('has no axe violations, open or closed', async () => {
    api = fakeApi([]);
    const { container } = renderIt();
    await screen.findByText(copy.unnamed);
    expect(
      (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
    ).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: copy.set }));
    expect(
      (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
    ).toEqual([]);
  });
});
