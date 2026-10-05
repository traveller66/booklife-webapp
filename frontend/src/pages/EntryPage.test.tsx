import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { art, stories, worlds as copy } from '../content/site';
import type { Entry } from '../lib/world-entries';
import { fakeApi, makeEntry, makeWorld, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

describe('EntryPage', () => {
  let api: FakeApi;
  const world = makeWorld({ name: 'earthsea' });

  afterEach(() => {
    api?.restore();
  });

  /** The Archipelago > Gont > Re Albi and Ten Alders; The Kargs at the top. Opens the one named. */
  const open = async (
    which: 'archipelago' | 'gont' | 're' | 'kargs' = 'gont',
    overrides: Partial<Entry> = {},
  ) => {
    const archipelago = makeEntry(world.id, { name: 'The Archipelago' });
    const gont = makeEntry(world.id, {
      name: 'gont',
      parentId: archipelago.id,
      summary: 'A mountain isle.',
      body: 'Goats and wizards.',
    });
    const re = makeEntry(world.id, { name: 'Re Albi', parentId: gont.id });
    const alders = makeEntry(world.id, { name: 'Ten Alders', kind: 'landscape', parentId: gont.id });
    const kargs = makeEntry(world.id, { name: 'The Kargs', kind: 'culture' });
    const all = { archipelago, gont, re, alders, kargs };
    Object.assign(all[which], overrides);
    api = fakeApi({ worlds: [world], entries: [archipelago, gont, re, alders, kargs] });
    const rendered = renderAt(`/worlds/${world.id}/entries/${all[which].id}`);
    await screen.findByRole('heading', { level: 1, name: new RegExp(`^${all[which].name}$`, 'i') });
    // The picture section loads after the entry; wait for it so later calls are predictable.
    await screen.findByText(art.entryPicture.empty, { exact: false });
    return { ...all, ...rendered };
  };

  it('opens the entry with its fields, where it sits, and a way back to its world', async () => {
    const { gont, archipelago } = await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Gont' })).toBeInTheDocument();
    expect(screen.getByText('Place', { selector: '.eyebrow' })).toBeInTheDocument();
    expect(screen.getByLabelText(copy.entry.nameLabel)).toHaveValue('gont');
    expect(screen.getByLabelText(copy.entry.kindLabel)).toHaveValue('location');
    expect(screen.getByLabelText(copy.entry.parentLabel)).toHaveValue(archipelago.id);
    expect(screen.getByLabelText(copy.entry.summaryLabel)).toHaveValue('A mountain isle.');
    expect(screen.getByLabelText(copy.entry.bodyLabel)).toHaveValue('Goats and wizards.');
    const path = screen.getByRole('navigation', { name: copy.entry.pathLabel });
    expect(within(path).getByRole('link', { name: 'The Archipelago' })).toHaveAttribute(
      'href',
      `/worlds/${world.id}/entries/${archipelago.id}`,
    );
    expect(screen.getByRole('link', { name: 'Earthsea' })).toHaveAttribute('href', `/worlds/${world.id}`);
    expect(
      api.calls
        .map((c) => c.url)
        .filter((u) => u !== '/api/auth/session')
        .sort(),
    ).toEqual(
      [
        `/api/entries/${gont.id}`,
        `/api/worlds/${world.id}`,
        `/api/worlds/${world.id}/entries`,
        '/api/art',
      ].sort(),
    );
  });

  it('lists what is inside it, by name, each a link', async () => {
    const { re, alders } = await open();
    const inside = within(screen.getByRole('region', { name: copy.entry.childrenHeading }));
    const links = inside.getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['Re Albi Place', 'Ten Alders Landscape']);
    expect(links[0]).toHaveAttribute('href', `/worlds/${world.id}/entries/${re.id}`);
    expect(links[1]).toHaveAttribute('href', `/worlds/${world.id}/entries/${alders.id}`);
  });

  it('says when nothing is inside it, and shows no path at the top of the world', async () => {
    await open('kargs');
    expect(screen.getByText(copy.entry.childrenEmpty)).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: copy.entry.pathLabel })).not.toBeInTheDocument();
  });

  it('offers only the moves the database would accept: never itself or anything inside it', async () => {
    await open('archipelago');
    const options = within(screen.getByLabelText(copy.entry.parentLabel)).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([copy.entry.top, 'The Kargs']);
  });

  it('moves the entry and saves only what changed; the path follows', async () => {
    const { gont, kargs } = await open();
    fireEvent.change(screen.getByLabelText(copy.entry.parentLabel), { target: { value: kargs.id } });
    fireEvent.change(screen.getByLabelText(copy.entry.summaryLabel), { target: { value: 'An isle.' } });
    fireEvent.click(screen.getByRole('button', { name: copy.entry.save }));
    await waitFor(() =>
      expect(screen.getAllByRole('status').some((s) => s.textContent === copy.entry.saved)).toBe(true),
    );
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/entries/${gont.id}`,
      body: { parentId: kargs.id, summary: 'An isle.' },
    });
    const path = screen.getByRole('navigation', { name: copy.entry.pathLabel });
    expect(
      within(path)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['The Kargs']);
  });

  it('moves it to the top, renames it and changes its kind; the heading follows', async () => {
    const { gont } = await open();
    fireEvent.change(screen.getByLabelText(copy.entry.parentLabel), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(copy.entry.nameLabel), { target: { value: ' Gont Isle ' } });
    fireEvent.change(screen.getByLabelText(copy.entry.kindLabel), { target: { value: 'landscape' } });
    fireEvent.change(screen.getByLabelText(copy.entry.kindLabel), { target: { value: 'not-a-kind' } });
    fireEvent.click(screen.getByRole('button', { name: copy.entry.save }));
    await screen.findByRole('heading', { level: 1, name: 'Gont Isle' });
    expect(screen.getByText('Landscape', { selector: '.eyebrow' })).toBeInTheDocument();
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/entries/${gont.id}`,
      body: { name: 'Gont Isle', kind: 'landscape', parentId: null },
    });
    expect(screen.queryByRole('navigation', { name: copy.entry.pathLabel })).not.toBeInTheDocument();
  });

  it('says when nothing changed, refuses an emptied name, and shows the server’s refusal', async () => {
    await open();
    const before = api.calls.length;
    fireEvent.click(screen.getByRole('button', { name: copy.entry.save }));
    await waitFor(() =>
      expect(screen.getAllByRole('status').some((s) => s.textContent === copy.entry.nothingToSave)).toBe(
        true,
      ),
    );
    expect(api.calls).toHaveLength(before);
    fireEvent.change(screen.getByLabelText(copy.entry.nameLabel), { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: copy.entry.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent('An entry needs a name.');
    api.fail({
      status: 400,
      body: {
        error: 'Refused.',
        issues: [{ path: 'parentId', message: 'An entry cannot sit inside itself.' }],
      },
    });
    fireEvent.change(screen.getByLabelText(copy.entry.nameLabel), { target: { value: 'Gont' } });
    fireEvent.click(screen.getByRole('button', { name: copy.entry.save }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('An entry cannot sit inside itself.'),
    );
  });

  it('asks before deleting, says what happens to what is inside, and goes back to the world', async () => {
    const { gont, re, router } = await open();
    fireEvent.click(screen.getByRole('button', { name: copy.entry.delete }));
    const dialog = screen.getByRole('dialog', { name: copy.entry.confirm.heading });
    expect(dialog).toHaveTextContent(copy.entry.confirm.text);
    fireEvent.click(screen.getByRole('button', { name: copy.entry.confirm.cancel }));
    expect(api.calls.filter((c) => c.method === 'DELETE')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: copy.entry.delete }));
    fireEvent.click(screen.getByRole('button', { name: copy.entry.confirm.confirm }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/worlds/${world.id}`));
    expect(api.calls.filter((c) => c.method === 'DELETE')).toEqual([
      { method: 'DELETE', url: `/api/entries/${gont.id}` },
    ]);
    expect(api.entries.find((e) => e.id === re.id)?.parentId).toBeNull();
  });

  it('shows the problem when a delete fails, and stays', async () => {
    const { router, gont } = await open();
    api.fail({ status: 500, body: { error: 'Could not delete the entry.' } });
    fireEvent.click(screen.getByRole('button', { name: copy.entry.delete }));
    fireEvent.click(screen.getByRole('button', { name: copy.entry.confirm.confirm }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete the entry.');
    expect(router.state.location.pathname).toBe(`/worlds/${world.id}/entries/${gont.id}`);
  });

  it('opens another entry from the path, in place', async () => {
    const { archipelago } = await open();
    fireEvent.click(
      within(screen.getByRole('navigation', { name: copy.entry.pathLabel })).getByRole('link', {
        name: 'The Archipelago',
      }),
    );
    await screen.findByRole('heading', { level: 1, name: 'The Archipelago' });
    expect(screen.getByLabelText(copy.entry.nameLabel)).toHaveValue(archipelago.name);
  });

  it('says plainly when there is nothing at the address', async () => {
    api = fakeApi({ worlds: [world] });
    renderAt(`/worlds/${world.id}/entries/00000000-0000-4000-8000-999999999999`);
    expect(await screen.findByRole('heading', { level: 1, name: copy.entry.notFound })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: copy.entry.back })[0]).toHaveAttribute(
      'href',
      `/worlds/${world.id}`,
    );
  });

  it('treats an entry reached under the wrong world as not there', async () => {
    const other = makeWorld({ name: 'Narnia' });
    const roke = makeEntry(world.id, { name: 'Roke' });
    api = fakeApi({ worlds: [world, other], entries: [roke] });
    renderAt(`/worlds/${other.id}/entries/${roke.id}`);
    expect(await screen.findByRole('heading', { level: 1, name: copy.entry.notFound })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Roke' })).not.toBeInTheDocument();
  });

  it('shows the out-of-reach notice, and the server’s message on other failures', async () => {
    api = fakeApi();
    api.fail('unreachable');
    renderAt(`/worlds/${world.id}/entries/00000000-0000-4000-8000-000000000001`);
    expect(
      await screen.findByRole('heading', { level: 2, name: stories.unreachable.heading }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: copy.entry.back })).toHaveAttribute(
      'href',
      `/worlds/${world.id}`,
    );
    api.fail({ status: 500, body: { error: 'Could not read the entry.' } });
    fireEvent.click(screen.getByRole('button', { name: stories.unreachable.retry }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the entry.');
  });

  it('has no axe violations with the entry loaded', async () => {
    const { container } = await open();
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
