import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { art as copy, artKinds } from '../content/site';
import { MAX_UPLOAD_BYTES } from '../lib/art';
import { fakeApi, makeCharacter, makePicture, makeStory, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

/** The pictures in the gallery, by their titles as shown. */
const gallery = () => {
  const list = screen.queryByRole('region', { name: copy.list.heading });
  return list
    ? within(list)
        .queryAllByRole('link')
        .map((link) => link.textContent)
    : [];
};
const form = () => within(screen.getByRole('form', { name: copy.upload.heading }));
const uploads = (api: FakeApi) => api.calls.filter((c) => c.method === 'POST' && c.url === '/api/art');
const png = (name = 'lighthouse_at-dusk.png', size = 64) =>
  new File([new Uint8Array(size)], name, { type: 'image/png' });

describe('ArtPage', () => {
  let api: FakeApi;

  beforeEach(() => {
    // jsdom keeps no files in memory to point at; the preview's address is made up here.
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() }),
    );
  });

  afterEach(() => {
    api?.restore();
  });

  it('shows the pictures, newest first, each a link to its own page, and a way back to the workshop', async () => {
    const story = makeStory({ title: 'the lighthouse' });
    api = fakeApi({
      stories: [story],
      pictures: [
        makePicture({ title: 'old map', kind: 'map', createdAt: '2026-10-01T00:00:00.000Z' }),
        makePicture({ title: 'the cover', kind: 'cover', storyId: story.id, storyTitle: story.title }),
      ],
    });
    api.pictures[0]!.characterName = 'Mira';
    renderAt('/art');
    expect(screen.getByRole('heading', { level: 1, name: copy.list.heading })).toBeInTheDocument();
    expect(screen.getByText(copy.list.loading)).toHaveAttribute('role', 'status');
    await waitFor(() => expect(gallery()).toEqual(['The Cover', 'Old Map']));
    const cover = screen.getByRole('link', { name: /The Cover/ });
    expect(cover).toHaveAttribute('href', `/art/${api.pictures[1]!.id}`);
    const thumbnail = cover.querySelector('img');
    expect(thumbnail).toHaveAttribute('src', `/api/art/${api.pictures[1]!.id}/thumbnail`);
    expect(thumbnail).toHaveAttribute('loading', 'lazy');
    // No description: the title beside it names the picture, so it is not said twice.
    expect(thumbnail).toHaveAttribute('alt', '');
    expect(screen.getByText('The Lighthouse', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText(artKinds.map, { selector: 'span.pill' })).toBeInTheDocument();
    expect(screen.getByText('Mira')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: copy.list.back })).toHaveAttribute('href', '/#tools');
  });

  it('says there is nothing yet, and nothing matching', async () => {
    api = fakeApi();
    const { router } = renderAt('/art');
    expect(await screen.findByText(copy.list.empty)).toBeInTheDocument();
    await router.navigate('/art?kind=map');
    expect(await screen.findByText(copy.list.noMatch)).toBeInTheDocument();
  });

  it('filters by kind and by story, keeping both in the address', async () => {
    const story = makeStory({ title: 'Lighthouse' });
    api = fakeApi({
      stories: [story],
      pictures: [
        makePicture({ title: 'Map', kind: 'map' }),
        makePicture({ title: 'Cover', kind: 'cover', storyId: story.id, storyTitle: story.title }),
      ],
    });
    const { router } = renderAt('/art');
    await waitFor(() => expect(gallery()).toHaveLength(2));
    expect(screen.getByRole('button', { name: copy.list.everyKind })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: artKinds.map }));
    await waitFor(() => expect(gallery()).toEqual(['Map']));
    expect(router.state.location.search).toBe('?kind=map');
    expect(screen.getByRole('button', { name: artKinds.map })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: copy.list.everyKind }));
    await waitFor(() => expect(gallery()).toHaveLength(2));

    await screen.findAllByRole('option', { name: 'Lighthouse' });
    fireEvent.change(screen.getByLabelText(copy.list.storyLabel), { target: { value: story.id } });
    await waitFor(() => expect(gallery()).toEqual(['Cover']));
    expect(router.state.location.search).toBe(`?story=${story.id}`);
    expect(api.calls).toContainEqual({ method: 'GET', url: `/api/art?storyId=${story.id}` });
    // The story chosen is the story a new picture is kept with.
    expect(form().getByLabelText(copy.upload.storyLabel)).toHaveValue(story.id);
  });

  it('ignores a kind in the address that is not a kind', async () => {
    api = fakeApi({ pictures: [makePicture({ title: 'One' })] });
    renderAt('/art?kind=__proto__');
    await waitFor(() => expect(gallery()).toEqual(['One']));
    expect(api.calls).toContainEqual({ method: 'GET', url: '/api/art' });
  });

  it('adds a picture: shows it before sending, sends the file and the fields, and joins the gallery', async () => {
    api = fakeApi();
    renderAt('/art');
    await screen.findByText(copy.list.empty);
    fireEvent.change(form().getByLabelText(copy.upload.fileLabel), { target: { files: [png()] } });
    expect(form().getByRole('img', { name: copy.upload.preview })).toHaveAttribute('src', 'blob:preview');
    expect(form().getByText('lighthouse_at-dusk.png')).toBeInTheDocument();
    fireEvent.change(form().getByLabelText(copy.upload.altLabel), { target: { value: 'A lamp at dusk.' } });
    fireEvent.change(form().getByLabelText(copy.upload.kindLabel), { target: { value: 'cover' } });
    fireEvent.click(form().getByRole('button', { name: copy.upload.submit }));
    expect(await form().findByText(copy.upload.added)).toBeInTheDocument();
    expect(uploads(api)).toEqual([
      {
        method: 'POST',
        url: '/api/art',
        body: { altText: 'A lamp at dusk.', kind: 'cover', file: 'lighthouse_at-dusk.png' },
      },
    ]);
    await waitFor(() => expect(gallery()).toEqual(['Lighthouse at Dusk']));
    // The form is ready for the next one.
    expect(form().queryByRole('img')).not.toBeInTheDocument();
    expect(form().getByLabelText(copy.upload.altLabel)).toHaveValue('');
  });

  it('takes a picture dropped on the field, and lights up while one is held over it', async () => {
    api = fakeApi();
    renderAt('/art');
    await screen.findByText(copy.list.empty);
    const zone = screen.getByTestId('drop-zone');
    fireEvent.dragOver(zone);
    expect(zone.className).toMatch(/dropping/);
    fireEvent.dragLeave(zone);
    expect(zone.className).not.toMatch(/dropping/);
    fireEvent.drop(zone, { dataTransfer: { files: [png('dropped.png')] } });
    expect(form().getByText('dropped.png')).toBeInTheDocument();
    fireEvent.click(form().getByRole('button', { name: copy.upload.submit }));
    await waitFor(() => expect(uploads(api)).toHaveLength(1));
  });

  it('refuses before sending: no picture, a file of another kind, an empty one, a large one', async () => {
    api = fakeApi();
    renderAt('/art');
    await screen.findByText(copy.list.empty);
    fireEvent.click(form().getByRole('button', { name: copy.upload.submit }));
    expect(await form().findByRole('alert')).toHaveTextContent(copy.upload.needsFile);
    expect(form().getByLabelText(copy.upload.fileLabel)).toHaveAttribute('aria-invalid', 'true');
    for (const [file, words] of [
      [new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' }), /PNG, JPEG, WebP or GIF/],
      [png('empty.png', 0), /empty/],
      [png('huge.png', MAX_UPLOAD_BYTES + 1), /at most 10 MB/],
    ] as const) {
      fireEvent.change(form().getByLabelText(copy.upload.fileLabel), { target: { files: [file] } });
      expect(form().getByRole('alert')).toHaveTextContent(words);
      expect(form().queryByRole('img')).not.toBeInTheDocument();
    }
    fireEvent.click(form().getByRole('button', { name: copy.upload.submit }));
    expect(uploads(api)).toEqual([]);
    // Choosing nothing at all clears the choice.
    fireEvent.change(form().getByLabelText(copy.upload.fileLabel), { target: { files: [] } });
    expect(form().queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows the server’s refusal and keeps the choice', async () => {
    api = fakeApi();
    renderAt('/art');
    await screen.findByText(copy.list.empty);
    fireEvent.change(form().getByLabelText(copy.upload.fileLabel), { target: { files: [png()] } });
    api.failAt('/api/art', {
      status: 400,
      body: {
        error: 'x',
        issues: [{ path: 'file', message: 'That file is not a picture BookLife can keep.' }],
      },
    });
    fireEvent.click(form().getByRole('button', { name: copy.upload.submit }));
    expect(await form().findByRole('alert')).toHaveTextContent(
      'That file is not a picture BookLife can keep.',
    );
    expect(form().getByRole('img', { name: copy.upload.preview })).toBeInTheDocument();
  });

  it('arrives from a character ready to add their portrait: the story, the character and the kind chosen', async () => {
    const story = makeStory({ title: 'Lighthouse' });
    const mira = makeCharacter(story.id, { name: 'Mira' });
    api = fakeApi({ stories: [story], characters: [mira, makeCharacter(story.id, { name: 'Tom' })] });
    renderAt(`/art?story=${story.id}&character=${mira.id}`);
    await screen.findByText(copy.list.noMatch);
    expect(form().getByLabelText(copy.upload.kindLabel)).toHaveValue('character');
    await waitFor(() => expect(form().getByLabelText(copy.upload.characterLabel)).toHaveValue(mira.id));
    fireEvent.change(form().getByLabelText(copy.upload.fileLabel), { target: { files: [png('mira.png')] } });
    fireEvent.click(form().getByRole('button', { name: copy.upload.submit }));
    await waitFor(() =>
      expect(uploads(api)[0]?.body).toEqual({
        kind: 'character',
        storyId: story.id,
        characterId: mira.id,
        file: 'mira.png',
      }),
    );
    expect(api.pictures[0]).toMatchObject({ characterName: 'Mira', storyTitle: 'Lighthouse' });
  });

  it('lets go of the character when another story is chosen, and offers none for a story with no cast', async () => {
    const lighthouse = makeStory({ title: 'Lighthouse' });
    const empty = makeStory({ title: 'Empty' });
    api = fakeApi({
      stories: [lighthouse, empty],
      characters: [makeCharacter(lighthouse.id, { name: 'Mira' })],
    });
    renderAt('/art');
    await screen.findByText(copy.list.empty);
    await form().findByRole('option', { name: 'Lighthouse' });
    fireEvent.change(form().getByLabelText(copy.upload.storyLabel), { target: { value: lighthouse.id } });
    const who = await form().findByLabelText(copy.upload.characterLabel);
    fireEvent.change(who, { target: { value: api.characters[0]!.id } });
    fireEvent.change(form().getByLabelText(copy.upload.storyLabel), { target: { value: empty.id } });
    await waitFor(() => expect(form().queryByLabelText(copy.upload.characterLabel)).not.toBeInTheDocument());
    fireEvent.change(form().getByLabelText(copy.upload.fileLabel), { target: { files: [png('x.png')] } });
    fireEvent.click(form().getByRole('button', { name: copy.upload.submit }));
    await waitFor(() =>
      expect(uploads(api)[0]?.body).toEqual({ kind: 'other', storyId: empty.id, file: 'x.png' }),
    );
  });

  it('shows a story’s picture book in order, and moves a page with the arrows', async () => {
    const story = makeStory({ title: 'Lighthouse' });
    const page = (title: string, pagePosition: number) =>
      makePicture({ title, kind: 'page', storyId: story.id, storyTitle: story.title, pagePosition });
    api = fakeApi({ stories: [story], pictures: [page('Two', 2), page('One', 1), page('Three', 3)] });
    renderAt(`/art?story=${story.id}`);
    const book = await screen.findByRole('region', { name: copy.book.heading });
    const order = () =>
      within(book)
        .getAllByRole('listitem')
        .map((li) => within(li).getByRole('link').textContent);
    expect(order()).toEqual(['One', 'Two', 'Three']);
    expect(within(book).getByRole('button', { name: `${copy.book.moveUp}: One` })).toBeDisabled();
    expect(within(book).getByRole('button', { name: `${copy.book.moveDown}: Three` })).toBeDisabled();
    fireEvent.click(within(book).getByRole('button', { name: `${copy.book.moveDown}: One` }));
    await waitFor(() => expect(order()).toEqual(['Two', 'One', 'Three']));
    const put = api.calls.find((c) => c.method === 'PUT');
    expect(put?.url).toBe(`/api/stories/${story.id}/pages/order`);
    expect((put?.body as { order: string[] }).order).toHaveLength(3);
    expect(within(book).getByText(`${copy.book.page} 1`)).toBeInTheDocument();
  });

  it('puts the order back and says why when a move is refused', async () => {
    const story = makeStory();
    api = fakeApi({
      stories: [story],
      pictures: [
        makePicture({ title: 'One', kind: 'page', storyId: story.id, pagePosition: 1 }),
        makePicture({ title: 'Two', kind: 'page', storyId: story.id, pagePosition: 2 }),
      ],
    });
    renderAt(`/art?story=${story.id}`);
    const book = await screen.findByRole('region', { name: copy.book.heading });
    api.failAt(`/api/stories/${story.id}/pages/order`, {
      status: 400,
      body: { error: 'The order must name every page.' },
    });
    fireEvent.click(within(book).getByRole('button', { name: `${copy.book.moveUp}: Two` }));
    expect(await within(book).findByRole('alert')).toHaveTextContent('The order must name every page.');
    expect(
      within(book)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['One', 'Two']);
  });

  it('shows no picture book when its pages cannot be read, and the gallery carries on', async () => {
    const story = makeStory();
    api = fakeApi({
      stories: [story],
      pictures: [makePicture({ kind: 'page', storyId: story.id, pagePosition: 1 })],
    });
    const fetchMock = vi.mocked(fetch);
    const real = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((input, init) =>
      String(input).includes('kind=page')
        ? Promise.reject(new TypeError('Failed to fetch'))
        : real(input, init),
    );
    renderAt(`/art?story=${story.id}`);
    await waitFor(() => expect(gallery()).toHaveLength(1));
    expect(screen.queryByRole('region', { name: copy.book.heading })).not.toBeInTheDocument();
  });

  it('shows no picture book for a story without pages, nor without a story', async () => {
    const story = makeStory();
    api = fakeApi({ stories: [story], pictures: [makePicture({ kind: 'cover', storyId: story.id })] });
    const { router } = renderAt(`/art?story=${story.id}`);
    await waitFor(() => expect(gallery()).toHaveLength(1));
    expect(screen.queryByRole('region', { name: copy.book.heading })).not.toBeInTheDocument();
    await router.navigate('/art');
    await waitFor(() => expect(gallery()).toHaveLength(1));
    expect(screen.queryByRole('region', { name: copy.book.heading })).not.toBeInTheDocument();
  });

  it('says when the workshop cannot be reached, and holds the upload back', async () => {
    api = fakeApi();
    api.fail('unreachable');
    renderAt('/art');
    expect(await screen.findByRole('heading', { name: /out of reach/i })).toBeInTheDocument();
    expect(form().getByRole('button', { name: copy.upload.submit })).toBeDisabled();
  });

  it('shows a refusal of the list as it is', async () => {
    api = fakeApi();
    api.failAt('/api/art', { status: 500, body: { error: 'Could not read Art Grab.' } });
    renderAt('/art');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read Art Grab.');
  });

  it('has no axe violations with pictures and a picture book shown', async () => {
    const story = makeStory();
    api = fakeApi({
      stories: [story],
      characters: [makeCharacter(story.id)],
      pictures: [makePicture({ kind: 'page', storyId: story.id, pagePosition: 1 }), makePicture()],
    });
    const { container } = renderAt(`/art?story=${story.id}`);
    await screen.findByRole('region', { name: copy.book.heading });
    fireEvent.change(form().getByLabelText(copy.upload.fileLabel), { target: { files: [png()] } });
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
