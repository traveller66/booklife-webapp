import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { art, artKinds } from '../content/site';
import type { Picture } from '../lib/art';
import { fakeApi, makeEntry, makePicture, makeWorld, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

const copy = art.entryPicture;

/**
 * A world entry's picture, through the entry's page: the picture shown, and
 * a choice of any picture in Art Grab, maps first, saved on its own.
 */
describe('EntryPictureSection', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  const section = () => within(screen.getByRole('region', { name: copy.heading }));

  async function open(pictures: Picture[], artAssetId: string | null = null) {
    const world = makeWorld({ name: 'Earthsea' });
    const entry = makeEntry(world.id, { name: 'gont', artAssetId });
    api = fakeApi({ worlds: [world], entries: [entry], pictures });
    renderAt(`/worlds/${world.id}/entries/${entry.id}`);
    await screen.findByRole('heading', { level: 1, name: 'Gont' });
    return { world, entry };
  }

  it('offers no picture and every picture, maps first, and shows the one chosen once saved', async () => {
    const cover = makePicture({ title: 'a cover', kind: 'cover' });
    const map = makePicture({ title: 'the isles', kind: 'map', altText: 'A chart of the isles.' });
    const { entry } = await open([cover, map]);
    const select = await section().findByLabelText(copy.label);
    expect(select).toHaveValue('');
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([copy.none, `The Isles (${artKinds.map})`, `A Cover (${artKinds.cover})`]);
    const show = section().getByRole('button', { name: copy.save });
    expect(show).toBeDisabled();
    fireEvent.change(select, { target: { value: map.id } });
    fireEvent.click(show);
    expect(await section().findByText(copy.saved)).toBeInTheDocument();
    expect(api.calls).toContainEqual({
      method: 'PATCH',
      url: `/api/entries/${entry.id}`,
      body: { artAssetId: map.id },
    });
    const image = section().getByRole('img', { name: 'A chart of the isles.' });
    expect(image).toHaveAttribute('src', `/api/art/${map.id}/image`);
    expect(section().getByRole('link', { name: 'The Isles' })).toHaveAttribute('href', `/art/${map.id}`);
  });

  it('shows the picture an entry already has, and takes it away', async () => {
    const map = makePicture({ title: 'the isles', kind: 'map' });
    const { entry } = await open([map], map.id);
    await waitFor(() => expect(section().getByRole('img', { name: 'the isles' })).toBeInTheDocument());
    expect(section().getByLabelText(copy.label)).toHaveValue(map.id);
    fireEvent.change(section().getByLabelText(copy.label), { target: { value: '' } });
    fireEvent.click(section().getByRole('button', { name: copy.save }));
    await waitFor(() => expect(section().queryByRole('img')).not.toBeInTheDocument());
    expect(api.calls).toContainEqual({
      method: 'PATCH',
      url: `/api/entries/${entry.id}`,
      body: { artAssetId: null },
    });
  });

  it('says when Art Grab has no pictures yet, with the way to add one', async () => {
    await open([]);
    expect(await section().findByText(copy.empty, { exact: false })).toBeInTheDocument();
    expect(section().getByRole('link', { name: copy.add })).toHaveAttribute('href', '/art#add-picture');
    expect(section().queryByLabelText(copy.label)).not.toBeInTheDocument();
  });

  it('says why when the choice cannot be saved', async () => {
    const map = makePicture({ kind: 'map' });
    const { entry } = await open([map]);
    await section().findByLabelText(copy.label);
    api.failAt(`/api/entries/${entry.id}`, {
      status: 400,
      body: { error: 'x', issues: [{ path: 'artAssetId', message: 'That picture is not in Art Grab.' }] },
    });
    fireEvent.change(section().getByLabelText(copy.label), { target: { value: map.id } });
    fireEvent.click(section().getByRole('button', { name: copy.save }));
    expect(await section().findByRole('alert')).toHaveTextContent('That picture is not in Art Grab.');
  });

  it('says why when Art Grab cannot be read, and the entry stays usable', async () => {
    const world = makeWorld();
    const entry = makeEntry(world.id, { name: 'gont' });
    api = fakeApi({ worlds: [world], entries: [entry] });
    api.failAt('/api/art', { status: 500, body: { error: 'Could not read Art Grab.' } });
    renderAt(`/worlds/${world.id}/entries/${entry.id}`);
    await screen.findByRole('heading', { level: 1, name: 'Gont' });
    expect(await section().findByRole('alert')).toHaveTextContent('Could not read Art Grab.');
    expect(section().queryByText(copy.empty, { exact: false })).not.toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Edit the entry' })).toBeInTheDocument();
  });
});
