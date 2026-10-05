import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { stories, worlds as copy } from '../content/site';
import type { Entry } from '../lib/world-entries';
import type { World } from '../lib/worlds';
import { fakeApi, makeEntry, makeStory, makeWorld, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

const worldForm = () => within(screen.getByRole('form', { name: 'Edit the world' }));
const addForm = () => within(screen.getByRole('form', { name: copy.entries.add.heading }));
const entriesRegion = () => within(screen.getByRole('region', { name: copy.entries.heading }));
const tree = () => entriesRegion().getByRole('list', { name: copy.entries.heading });

describe('WorldPage', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  /** Earthsea: The Archipelago > Gont > Re Albi, and The Kargs at the top. */
  const open = async (worldOverrides: Partial<World> = {}, more: { entries?: Entry[] } = {}) => {
    const world = makeWorld({
      name: 'earthsea',
      description: 'Islands.',
      rules: 'Names.',
      ...worldOverrides,
    });
    const archipelago = makeEntry(world.id, { name: 'The Archipelago', summary: 'Many islands.' });
    const gont = makeEntry(world.id, { name: 'Gont', parentId: archipelago.id });
    const re = makeEntry(world.id, { name: 'Re Albi', parentId: gont.id });
    const kargs = makeEntry(world.id, { name: 'The Kargs', kind: 'culture' });
    const kept = makeStory({ title: 'a wizard', worldId: world.id, status: 'drafting' });
    const away = makeStory({ title: 'Tehanu', worldId: world.id, archivedAt: '2026-10-03T21:00:00.000Z' });
    api = fakeApi({
      worlds: [world],
      entries: more.entries ?? [re, kargs, gont, archipelago],
      stories: [away, kept, makeStory({ title: 'Elsewhere' })],
    });
    const rendered = renderAt(`/worlds/${world.id}`);
    await screen.findByRole('heading', { level: 1, name: 'Earthsea' });
    return { world, archipelago, gont, re, kargs, kept, away, ...rendered };
  };

  it('opens the world with its fields, its counts, and a way back to the list', async () => {
    const { world } = await open();
    expect(worldForm().getByLabelText(copy.world.nameLabel)).toHaveValue('earthsea');
    expect(worldForm().getByLabelText(copy.world.descriptionLabel)).toHaveValue('Islands.');
    expect(worldForm().getByLabelText(copy.world.rulesLabel)).toHaveValue('Names.');
    expect(screen.getByText(/4 entries · 2 stories/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: copy.world.back })).toHaveAttribute('href', '/worlds');
    expect(
      api.calls
        .map((c) => c.url)
        .filter((u) => u !== '/api/auth/session')
        .sort(),
    ).toEqual([`/api/worlds/${world.id}`, `/api/worlds/${world.id}/entries`].sort());
  });

  it('shows the entries as a tree, each a link to its page, with kinds and summaries', async () => {
    const { world, archipelago, gont, re, kargs } = await open();
    const top = within(tree())
      .getAllByRole('listitem')
      .filter((li) => li.parentElement === tree());
    expect(top.map((li) => li.querySelector('a')?.textContent)).toEqual([
      expect.stringContaining('The Archipelago'),
      expect.stringContaining('The Kargs'),
    ]);
    const nested = within(top[0]!).getByRole('link', { name: /Re Albi/ });
    expect(nested).toHaveAttribute('href', `/worlds/${world.id}/entries/${re.id}`);
    expect(within(top[0]!).getByRole('link', { name: /Gont/ })).toHaveAttribute(
      'href',
      `/worlds/${world.id}/entries/${gont.id}`,
    );
    expect(
      within(top[0]!).getByRole('link', { name: /The Archipelago Place Many islands\./ }),
    ).toHaveAttribute('href', `/worlds/${world.id}/entries/${archipelago.id}`);
    expect(within(top[1]!).getByRole('link', { name: 'The Kargs Culture' })).toHaveAttribute(
      'href',
      `/worlds/${world.id}/entries/${kargs.id}`,
    );
  });

  it('filters by kind, listing the matches flat with where each one sits', async () => {
    await open();
    const filter = screen.getByLabelText(copy.entries.filterLabel);
    fireEvent.change(filter, { target: { value: 'location' } });
    const flat = entriesRegion().getByRole('list', { name: 'Place' });
    expect(
      within(flat)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      expect.stringContaining('The Archipelago'),
      expect.stringMatching(/Gont.*in The Archipelago$/),
      expect.stringMatching(/Re Albi.*in The Archipelago › Gont$/),
    ]);
    fireEvent.change(filter, { target: { value: 'creature' } });
    expect(entriesRegion().getByText(copy.entries.noneOfKind)).toBeInTheDocument();
    fireEvent.change(filter, { target: { value: 'no-such-kind' } });
    expect(tree()).toBeInTheDocument();
  });

  it('says the world is empty, with no filter to show', async () => {
    await open({}, { entries: [] });
    expect(entriesRegion().getByText(copy.entries.empty)).toBeInTheDocument();
    expect(screen.queryByLabelText(copy.entries.filterLabel)).not.toBeInTheDocument();
    expect(screen.getByText(/no entries yet/)).toBeInTheDocument();
  });

  it('adds an entry inside another, keeps the kind and the place for the next, and the counts follow', async () => {
    const { world, gont } = await open();
    fireEvent.change(addForm().getByLabelText(copy.entries.add.nameLabel), {
      target: { value: '  Ten Alders ' },
    });
    fireEvent.change(addForm().getByLabelText(copy.entries.add.kindLabel), {
      target: { value: 'landscape' },
    });
    const inside = addForm().getByLabelText(copy.entries.add.parentLabel);
    // The places are offered in tree order, indented by depth.
    expect(
      within(inside)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([copy.entries.add.top, 'The Archipelago', '  Gont', '    Re Albi', 'The Kargs']);
    fireEvent.change(inside, { target: { value: gont.id } });
    fireEvent.click(screen.getByRole('button', { name: copy.entries.add.submit }));
    expect(await within(tree()).findByRole('link', { name: /Ten Alders Landscape/ })).toBeInTheDocument();
    expect(api.calls.at(-1)).toEqual({
      method: 'POST',
      url: `/api/worlds/${world.id}/entries`,
      body: { name: 'Ten Alders', kind: 'landscape', parentId: gont.id },
    });
    expect(addForm().getByLabelText(copy.entries.add.nameLabel)).toHaveValue('');
    expect(addForm().getByLabelText(copy.entries.add.kindLabel)).toHaveValue('landscape');
    expect(addForm().getByLabelText(copy.entries.add.parentLabel)).toHaveValue(gont.id);
    expect(screen.getByText(/5 entries/)).toBeInTheDocument();
  });

  it('adds at the top by default, and refuses a blank name without calling the server', async () => {
    const { world } = await open();
    fireEvent.click(screen.getByRole('button', { name: copy.entries.add.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent('An entry needs a name.');
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
    fireEvent.change(addForm().getByLabelText(copy.entries.add.nameLabel), { target: { value: 'Roke' } });
    fireEvent.click(screen.getByRole('button', { name: copy.entries.add.submit }));
    await within(tree()).findByRole('link', { name: /Roke/ });
    expect(api.calls.at(-1)).toMatchObject({
      url: `/api/worlds/${world.id}/entries`,
      body: { name: 'Roke', kind: 'location', parentId: null },
    });
  });

  it('shows the server’s refusal of an entry', async () => {
    await open();
    api.fail({
      status: 400,
      body: {
        error: 'Refused.',
        issues: [{ path: 'parentId', message: 'That entry is not in this world.' }],
      },
    });
    fireEvent.change(addForm().getByLabelText(copy.entries.add.nameLabel), { target: { value: 'Stray' } });
    fireEvent.click(screen.getByRole('button', { name: copy.entries.add.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That entry is not in this world.');
  });

  it('lists the stories set here, those put away last and marked, each a link', async () => {
    const { kept, away } = await open();
    const region = within(screen.getByRole('region', { name: copy.storiesHere.heading }));
    const links = region.getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual([`/stories/${kept.id}`, `/stories/${away.id}`]);
    expect(links[0]).toHaveAccessibleName('A Wizard Drafting');
    expect(within(links[1]!).getByText(copy.storiesHere.putAway)).toBeInTheDocument();
  });

  it('says when no story is set here', async () => {
    api = fakeApi({ worlds: [makeWorld({ name: 'Empty' })] });
    renderAt(`/worlds/${api.worlds[0]!.id}`);
    expect(await screen.findByText(copy.storiesHere.empty)).toBeInTheDocument();
  });

  it('saves only what changed, and the heading follows', async () => {
    const { world } = await open();
    fireEvent.change(worldForm().getByLabelText(copy.world.nameLabel), {
      target: { value: ' The Archipelago ' },
    });
    fireEvent.change(worldForm().getByLabelText(copy.world.rulesLabel), { target: { value: 'True names.' } });
    fireEvent.click(screen.getByRole('button', { name: copy.world.save }));
    await screen.findByRole('heading', { level: 1, name: 'The Archipelago' });
    expect(screen.getAllByRole('status').some((s) => s.textContent === copy.world.saved)).toBe(true);
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/worlds/${world.id}`,
      body: { name: 'The Archipelago', rules: 'True names.' },
    });
  });

  it('says when nothing changed, refuses an emptied name, and shows the server’s refusal', async () => {
    await open();
    const before = api.calls.length;
    fireEvent.click(screen.getByRole('button', { name: copy.world.save }));
    await waitFor(() =>
      expect(screen.getAllByRole('status').some((s) => s.textContent === copy.world.nothingToSave)).toBe(
        true,
      ),
    );
    expect(api.calls).toHaveLength(before);
    fireEvent.change(worldForm().getByLabelText(copy.world.nameLabel), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: copy.world.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A world needs a name.');
    api.fail({ status: 400, body: { error: 'Refused.', issues: [{ path: 'rules', message: 'Too long.' }] } });
    fireEvent.change(worldForm().getByLabelText(copy.world.nameLabel), { target: { value: 'Fine' } });
    fireEvent.click(screen.getByRole('button', { name: copy.world.save }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Too long.'));
  });

  it('asks before deleting, can be talked out of it, and goes back to the list after', async () => {
    const { world, router, kept } = await open();
    fireEvent.click(screen.getByRole('button', { name: copy.world.delete }));
    const dialog = screen.getByRole('dialog', { name: copy.world.confirm.heading });
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveTextContent(copy.world.confirm.text);
    fireEvent.click(screen.getByRole('button', { name: copy.world.confirm.cancel }));
    expect(dialog).not.toHaveAttribute('open');
    expect(api.calls.filter((c) => c.method === 'DELETE')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: copy.world.delete }));
    fireEvent.click(screen.getByRole('button', { name: copy.world.confirm.confirm }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/worlds'));
    expect(api.calls.filter((c) => c.method === 'DELETE')).toEqual([
      { method: 'DELETE', url: `/api/worlds/${world.id}` },
    ]);
    expect(api.stories.find((s) => s.id === kept.id)?.worldId).toBeNull();
  });

  it('shows the problem when a delete fails, and stays', async () => {
    const { router, world } = await open();
    api.fail({ status: 500, body: { error: 'Could not delete the world.' } });
    fireEvent.click(screen.getByRole('button', { name: copy.world.delete }));
    fireEvent.click(screen.getByRole('button', { name: copy.world.confirm.confirm }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete the world.');
    expect(router.state.location.pathname).toBe(`/worlds/${world.id}`);
  });

  it('says plainly when there is no world at the address', async () => {
    api = fakeApi();
    renderAt('/worlds/00000000-0000-4000-8000-999999999999');
    expect(await screen.findByRole('heading', { level: 1, name: copy.world.notFound })).toBeInTheDocument();
    for (const link of screen.getAllByRole('link', { name: copy.world.back }))
      expect(link).toHaveAttribute('href', '/worlds');
  });

  it('shows the out-of-reach notice, and the server’s message on other failures', async () => {
    api = fakeApi();
    api.fail('unreachable');
    renderAt('/worlds/00000000-0000-4000-8000-000000000001');
    expect(
      await screen.findByRole('heading', { level: 2, name: stories.unreachable.heading }),
    ).toBeInTheDocument();
    api.fail({ status: 500, body: { error: 'Could not read the world.' } });
    fireEvent.click(screen.getByRole('button', { name: stories.unreachable.retry }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the world.');
  });

  it('has no axe violations with the world loaded', async () => {
    const { container } = await open();
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
