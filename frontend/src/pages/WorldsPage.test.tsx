import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { stories, worlds as copy } from '../content/site';
import { fakeApi, makeEntry, makeStory, makeWorld, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

/** The list of worlds only: the header and footer have lists of their own. */
const list = () => within(screen.getByRole('region', { name: copy.list.heading }));

describe('WorldsPage', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  it('lists the worlds, each a link with its counts, and a way back to the workshop', async () => {
    const earthsea = makeWorld({ name: 'earthsea', description: 'An archipelago.' });
    const narnia = makeWorld({ name: 'Narnia' });
    api = fakeApi({
      worlds: [earthsea, narnia],
      entries: [makeEntry(earthsea.id), makeEntry(earthsea.id)],
      stories: [makeStory({ worldId: earthsea.id })],
    });
    renderAt('/worlds');
    expect(screen.getByRole('heading', { level: 1, name: copy.list.heading })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(copy.list.loading);
    const items = await list().findAllByRole('listitem');
    expect(items).toHaveLength(2);
    const first = within(items[0]!).getByRole('link', { name: /Earthsea/ });
    expect(first).toHaveAttribute('href', `/worlds/${earthsea.id}`);
    expect(first).toHaveTextContent('An archipelago.');
    expect(first).toHaveTextContent('2 entries · 1 story');
    expect(within(items[1]!).getByRole('link')).toHaveTextContent('no entries yet · no stories yet');
    expect(screen.getByRole('link', { name: copy.list.back })).toHaveAttribute('href', '/#tools');
    expect(api.calls).toContainEqual({ method: 'GET', url: '/api/worlds' });
  });

  it('says there are no worlds yet', async () => {
    api = fakeApi();
    renderAt('/worlds');
    expect(await screen.findByText(copy.list.empty)).toBeInTheDocument();
    expect(list().queryByRole('list')).not.toBeInTheDocument();
  });

  it('begins a new world from the form and puts it first, clearing the field', async () => {
    api = fakeApi({ worlds: [makeWorld({ name: 'Narnia' })] });
    renderAt('/worlds');
    await list().findByRole('list');
    const name = screen.getByLabelText(copy.newWorld.nameLabel);
    fireEvent.change(name, { target: { value: '  Earthsea  ' } });
    fireEvent.click(screen.getByRole('button', { name: copy.newWorld.submit }));
    await waitFor(() => expect(list().getAllByRole('listitem')).toHaveLength(2));
    expect(within(list().getAllByRole('listitem')[0]!).getByText('Earthsea')).toBeInTheDocument();
    expect(name).toHaveValue('');
    expect(api.calls.at(-1)).toEqual({ method: 'POST', url: '/api/worlds', body: { name: 'Earthsea' } });
  });

  it('adds the first world to an empty list', async () => {
    api = fakeApi();
    renderAt('/worlds');
    await screen.findByText(copy.list.empty);
    fireEvent.change(screen.getByLabelText(copy.newWorld.nameLabel), { target: { value: 'Earthsea' } });
    fireEvent.click(screen.getByRole('button', { name: copy.newWorld.submit }));
    expect(await list().findByText('Earthsea')).toBeInTheDocument();
  });

  it('refuses a blank name without calling the server, and shows the server’s refusal otherwise', async () => {
    api = fakeApi();
    renderAt('/worlds');
    await screen.findByText(copy.list.empty);
    fireEvent.change(screen.getByLabelText(copy.newWorld.nameLabel), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: copy.newWorld.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A world needs a name.');
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
    expect(screen.getByLabelText(copy.newWorld.nameLabel)).toHaveAttribute('aria-invalid', 'true');

    api.fail({ status: 400, body: { error: 'Refused.', issues: [{ path: 'name', message: 'Too long.' }] } });
    fireEvent.change(screen.getByLabelText(copy.newWorld.nameLabel), { target: { value: 'Fine' } });
    fireEvent.click(screen.getByRole('button', { name: copy.newWorld.submit }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Too long.'));
  });

  it('shows the out-of-reach notice, with the form held back, and the message on other failures', async () => {
    api = fakeApi();
    api.fail('unreachable');
    renderAt('/worlds');
    expect(
      await screen.findByRole('heading', { level: 2, name: stories.unreachable.heading }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.newWorld.submit })).toBeDisabled();
    api.fail({ status: 500, body: { error: 'Could not read the worlds.' } });
    fireEvent.click(screen.getByRole('button', { name: stories.unreachable.retry }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the worlds.');
  });

  it('has no axe violations with worlds listed', async () => {
    api = fakeApi({ worlds: [makeWorld({ name: 'Earthsea', description: 'Islands.' })] });
    const { container } = renderAt('/worlds');
    await list().findByRole('list');
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
