import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { art, artKinds } from '../content/site';
import type { Picture } from '../lib/art';
import {
  fakeApi,
  makeCharacter,
  makeEntry,
  makePicture,
  makeStory,
  makeWorld,
  type FakeApi,
} from '../test/fake-api';
import { renderAt } from '../test/render';

const copy = art.picture;
const fields = art.upload;
const editor = () => within(screen.getByRole('form', { name: 'Edit the picture' }));
const page = () => within(screen.getByRole('article'));
const patches = (api: FakeApi) => api.calls.filter((c) => c.method === 'PATCH');

describe('PicturePage', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  /** A portrait of Mira, kept with her story; `setup` may add to the fake before the page opens. */
  async function open(
    extra: Partial<Picture> = {},
    setup: (api: FakeApi, picture: Picture) => void = () => {},
  ) {
    const story = makeStory({ title: 'the lighthouse' });
    const mira = makeCharacter(story.id, { name: 'Mira' });
    const picture = makePicture({
      title: 'mira at the lamp',
      altText: 'A girl holding a lamp.',
      kind: 'character',
      storyId: story.id,
      storyTitle: story.title,
      characterId: mira.id,
      characterName: 'Mira',
      width: 1600,
      height: 2000,
      byteSize: 250_000,
      ...extra,
    });
    api = fakeApi({ stories: [story], characters: [mira], pictures: [picture] });
    setup(api, picture);
    const view = renderAt(`/art/${picture.id}`);
    await screen.findByRole('heading', { level: 1, name: 'Mira at the Lamp' });
    return { ...view, story, mira, picture };
  }

  it('shows the picture whole, what it measures, and its fields', async () => {
    const { picture, story, mira } = await open();
    expect(screen.getByText(artKinds.character, { selector: '.eyebrow' })).toBeInTheDocument();
    const image = screen.getByRole('img', { name: 'A girl holding a lamp.' });
    expect(image).toHaveAttribute('src', `/api/art/${picture.id}/image`);
    expect(image).toHaveAttribute('width', '1600');
    expect(screen.getByText(`${copy.size}: 1,600 × 2,000 ${copy.pixels}`)).toBeInTheDocument();
    expect(screen.getByText(`${copy.file}: 244.1 KB`)).toBeInTheDocument();
    const full = screen.getByRole('link', { name: copy.openFull });
    expect(full).toHaveAttribute('href', `/api/art/${picture.id}/image`);
    expect(full).toHaveAttribute('rel', 'noopener noreferrer');
    expect(editor().getByLabelText(fields.titleLabel)).toHaveValue('mira at the lamp');
    expect(editor().getByLabelText(fields.altLabel)).toHaveValue('A girl holding a lamp.');
    expect(editor().getByLabelText(fields.kindLabel)).toHaveValue('character');
    await waitFor(() => expect(editor().getByLabelText(fields.storyLabel)).toHaveValue(story.id));
    await waitFor(() => expect(editor().getByLabelText(fields.characterLabel)).toHaveValue(mira.id));
    // The menu has an Art Grab link too; this is the page's own way back.
    expect(page().getByRole('link', { name: copy.back })).toHaveAttribute('href', '/art');
  });

  it('says where it appears: its story, its character, and the world entries that show it', async () => {
    const world = makeWorld({ name: 'earthsea' });
    const { story, mira } = await open({}, (fake, picture) => {
      fake.worlds.push(world);
      fake.entries.push(makeEntry(world.id, { name: 'gont', artAssetId: picture.id }));
    });
    const used = within(screen.getByRole('region', { name: copy.usedHeading }));
    expect(used.getByRole('link', { name: 'The Lighthouse' })).toHaveAttribute(
      'href',
      `/stories/${story.id}`,
    );
    expect(used.getByRole('link', { name: 'Mira' })).toHaveAttribute(
      'href',
      `/stories/${story.id}/characters/${mira.id}`,
    );
    expect(used.getByRole('link', { name: 'Gont' })).toHaveAttribute(
      'href',
      `/worlds/${world.id}/entries/${api.entries[0]!.id}`,
    );
    expect(used.getByText('(Earthsea)')).toBeInTheDocument();
  });

  it('says when it appears nowhere else, and describes itself by its title when it has no description', async () => {
    await open({ storyId: null, storyTitle: null, characterId: null, characterName: null, altText: '' });
    expect(screen.getByText(copy.usedEmpty)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'mira at the lamp' })).toBeInTheDocument();
  });

  it('saves only what changed, trimmed, and says so; says when nothing changed', async () => {
    const { picture } = await open();
    fireEvent.click(editor().getByRole('button', { name: copy.save }));
    expect(await editor().findByText(copy.nothingToSave)).toBeInTheDocument();
    fireEvent.change(editor().getByLabelText(fields.titleLabel), { target: { value: '  Mira, older ' } });
    fireEvent.change(editor().getByLabelText(fields.kindLabel), { target: { value: 'cover' } });
    fireEvent.click(editor().getByRole('button', { name: copy.save }));
    expect(await editor().findByText(copy.saved)).toBeInTheDocument();
    expect(patches(api)).toEqual([
      { method: 'PATCH', url: `/api/art/${picture.id}`, body: { title: 'Mira, older', kind: 'cover' } },
    ]);
    expect(screen.getByRole('heading', { level: 1, name: 'Mira, Older' })).toBeInTheDocument();
    expect(screen.getByText(artKinds.cover, { selector: '.eyebrow' })).toBeInTheDocument();
  });

  it('changes the description and the character, sending both', async () => {
    const { picture, story } = await open({}, (fake) => {
      fake.characters.push(makeCharacter(fake.stories[0]!.id, { name: 'Tom' }));
    });
    await editor().findByLabelText(fields.characterLabel);
    const tom = api.characters.find((c) => c.name === 'Tom')!;
    fireEvent.change(editor().getByLabelText(fields.altLabel), { target: { value: 'Mira and Tom. ' } });
    fireEvent.change(editor().getByLabelText(fields.characterLabel), { target: { value: tom.id } });
    fireEvent.click(editor().getByRole('button', { name: copy.save }));
    expect(await editor().findByText(copy.saved)).toBeInTheDocument();
    expect(patches(api)).toEqual([
      {
        method: 'PATCH',
        url: `/api/art/${picture.id}`,
        body: { altText: 'Mira and Tom.', characterId: tom.id },
      },
    ]);
    expect(api.pictures[0]).toMatchObject({ storyId: story.id, characterName: 'Tom' });
  });

  it('offers no character when the story’s cast cannot be read', async () => {
    await open({}, (fake) => {
      fake.failAt(`/api/stories/${fake.stories[0]!.id}/characters`, { status: 500, body: { error: 'No.' } });
    });
    await waitFor(() => expect(editor().getByLabelText(fields.storyLabel)).not.toHaveValue(''));
    expect(editor().queryByLabelText(fields.characterLabel)).not.toBeInTheDocument();
  });

  it('lets the character go when the story goes, and refuses an empty title before sending', async () => {
    const { picture } = await open();
    await editor().findByLabelText(fields.characterLabel);
    fireEvent.change(editor().getByLabelText(fields.storyLabel), { target: { value: '' } });
    expect(editor().queryByLabelText(fields.characterLabel)).not.toBeInTheDocument();
    fireEvent.click(editor().getByRole('button', { name: copy.save }));
    await waitFor(() =>
      expect(patches(api)).toEqual([
        { method: 'PATCH', url: `/api/art/${picture.id}`, body: { storyId: null, characterId: null } },
      ]),
    );
    fireEvent.change(editor().getByLabelText(fields.titleLabel), { target: { value: '   ' } });
    fireEvent.click(editor().getByRole('button', { name: copy.save }));
    expect(await editor().findByRole('alert')).toHaveTextContent('A picture needs a title.');
    expect(patches(api)).toHaveLength(1);
  });

  it('keeps a put-away story as a choice, and shows the server’s refusal', async () => {
    const { picture, story } = await open({}, (fake) => {
      fake.stories[0]!.archivedAt = '2026-10-04T00:00:00.000Z';
    });
    await waitFor(() => expect(editor().getByLabelText(fields.storyLabel)).toHaveValue(story.id));
    expect(editor().getByRole('option', { name: 'The Lighthouse' })).toBeInTheDocument();
    api.failAt(`/api/art/${picture.id}`, {
      status: 400,
      body: {
        error: 'x',
        issues: [{ path: 'characterId', message: 'That character is not in this picture’s story.' }],
      },
    });
    fireEvent.change(editor().getByLabelText(fields.kindLabel), { target: { value: 'map' } });
    fireEvent.click(editor().getByRole('button', { name: copy.save }));
    expect(await editor().findByRole('alert')).toHaveTextContent(
      'That character is not in this picture’s story.',
    );
  });

  it('deletes after asking, and returns to Art Grab', async () => {
    const { picture, router } = await open();
    fireEvent.click(editor().getByRole('button', { name: copy.delete }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(copy.confirm.text)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: copy.confirm.cancel }));
    expect(api.pictures).toHaveLength(1);
    fireEvent.click(editor().getByRole('button', { name: copy.delete }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: copy.confirm.confirm }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/art'));
    expect(api.calls).toContainEqual({ method: 'DELETE', url: `/api/art/${picture.id}` });
    expect(api.pictures).toEqual([]);
  });

  it('shows the problem when a delete fails, and stays', async () => {
    const { picture, router } = await open();
    api.failAt(`/api/art/${picture.id}`, { status: 500, body: { error: 'Could not delete the picture.' } });
    fireEvent.click(editor().getByRole('button', { name: copy.delete }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: copy.confirm.confirm }),
    );
    expect(await editor().findByRole('alert')).toHaveTextContent('Could not delete the picture.');
    expect(router.state.location.pathname).toBe(`/art/${picture.id}`);
  });

  it('says plainly when there is no such picture', async () => {
    api = fakeApi();
    renderAt('/art/00000000-0000-4000-8000-00000000dead');
    expect(await screen.findByRole('heading', { level: 1, name: copy.notFound })).toBeInTheDocument();
    expect(page().getAllByRole('link', { name: copy.back })).toHaveLength(2);
  });

  it('says when the workshop cannot be reached, and shows any other failure as it is', async () => {
    api = fakeApi();
    api.fail('unreachable');
    const { unmount } = renderAt('/art/00000000-0000-4000-8000-000000000001');
    expect(await screen.findByRole('heading', { name: /out of reach/i })).toBeInTheDocument();
    unmount();
    api.fail({ status: 500, body: { error: 'Could not read the picture.' } });
    renderAt('/art/00000000-0000-4000-8000-000000000001');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the picture.');
  });

  it('has no axe violations with the picture open', async () => {
    const { container } = await open();
    await editor().findByLabelText(fields.characterLabel);
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
