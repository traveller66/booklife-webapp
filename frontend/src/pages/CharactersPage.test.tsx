import { fireEvent, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { characters as copy, stories } from '../content/site';
import { fakeApi, makeStory, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

describe('CharactersPage (the way in)', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  it('lists the stories on the shelf, each a door to its cast, and leaves out what is put away', async () => {
    const mist = makeStory({ title: 'Mist' });
    const glade = makeStory({ title: 'The Glade' });
    const away = makeStory({ title: 'Put away', archivedAt: '2026-10-02T10:00:00.000Z' });
    api = fakeApi([mist, glade, away]);
    renderAt('/characters');
    expect(screen.getByRole('heading', { level: 1, name: copy.pick.heading })).toBeInTheDocument();
    expect(screen.getByText(copy.pick.intro)).toBeInTheDocument();
    const list = await within(screen.getByRole('region', { name: 'Your stories' })).findByRole('list');
    const links = within(list).getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', `/stories/${mist.id}`);
    expect(links[1]).toHaveAttribute('href', `/stories/${glade.id}`);
    expect(screen.queryByText('Put away')).not.toBeInTheDocument();
    expect(api.calls.filter((c) => c.url !== '/api/auth/session')).toEqual([
      { method: 'GET', url: '/api/stories' },
    ]);
  });

  it('points to the shelf when there are no stories yet', async () => {
    api = fakeApi([]);
    renderAt('/characters');
    expect(await screen.findByText(copy.pick.empty)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: copy.pick.toShelf })).toHaveAttribute('href', '/stories');
  });

  it('links back to the workshop and keeps the promise', async () => {
    api = fakeApi([]);
    renderAt('/characters');
    await screen.findByText(copy.pick.empty);
    expect(screen.getByRole('link', { name: /the workshop/i })).toHaveAttribute('href', '/#tools');
    expect(screen.getAllByText(/never sends them to an AI service/i).length).toBeGreaterThanOrEqual(1);
  });

  it('shows the out-of-reach notice when no backend answers, and the server’s message on other failures', async () => {
    api = fakeApi([]);
    api.fail('unreachable');
    renderAt('/characters');
    expect(
      await screen.findByRole('heading', { level: 2, name: stories.unreachable.heading }),
    ).toBeInTheDocument();
    api.fail({ status: 500, body: { error: 'Could not read the shelf.' } });
    fireEvent.click(screen.getByRole('button', { name: stories.unreachable.retry }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the shelf.');
  });

  it('has no axe violations with stories loaded', async () => {
    api = fakeApi([makeStory({ title: 'Mist' })]);
    const { container } = renderAt('/characters');
    await within(screen.getByRole('region', { name: 'Your stories' })).findByRole('list');
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
