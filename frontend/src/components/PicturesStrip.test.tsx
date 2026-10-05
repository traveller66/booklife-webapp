import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { art, artKinds } from '../content/site';
import { fakeApi, makeCharacter, makePicture, makeStory, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';
import { STRIP_SIZE } from './PicturesStrip';

/**
 * The pictures on a story's overview and on a character's profile, through
 * the whole page: a few pictures, covers first, and the ways into Art Grab,
 * already filtered and with the form filled in.
 */
describe('PicturesStrip', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  const strip = (heading: string) => within(screen.getByRole('region', { name: heading }));
  const shown = (heading: string) =>
    strip(heading)
      .queryAllByRole('listitem')
      .map((item) => within(item).getAllByRole('link')[0]!.textContent);

  it('shows a story’s pictures on its overview, covers first, with the ways to add one and see them all', async () => {
    const story = makeStory({ title: 'Lighthouse' });
    api = fakeApi({
      stories: [story],
      pictures: [
        makePicture({ title: 'page one', kind: 'page', storyId: story.id, pagePosition: 1 }),
        makePicture({ title: 'the cover', kind: 'cover', storyId: story.id, storyTitle: 'Lighthouse' }),
        makePicture({ title: 'elsewhere', kind: 'cover' }),
      ],
    });
    renderAt(`/stories/${story.id}`);
    const heading = art.storyPictures.heading;
    // The overview comes once the story has loaded; the strip's pictures after it.
    await screen.findByRole('region', { name: heading });
    await waitFor(() => expect(shown(heading)).toEqual(['The Cover', 'Page One']));
    expect(strip(heading).getByText(artKinds.cover, { selector: 'span.pill' })).toBeInTheDocument();
    // The strip is about this story: its cards leave its name off.
    expect(strip(heading).queryByText('Lighthouse')).not.toBeInTheDocument();
    expect(strip(heading).getByRole('link', { name: art.strip.add })).toHaveAttribute(
      'href',
      `/art?story=${story.id}#add-picture`,
    );
    expect(strip(heading).getByRole('link', { name: art.strip.open })).toHaveAttribute(
      'href',
      `/art?story=${story.id}`,
    );
    expect(strip(heading).queryByText(art.strip.more)).not.toBeInTheDocument();
  });

  it('says when a story has none yet, and shows at most a few, saying there are more', async () => {
    const story = makeStory();
    const busy = makeStory();
    api = fakeApi({
      stories: [story, busy],
      pictures: Array.from({ length: STRIP_SIZE + 2 }, (_, i) =>
        makePicture({ title: `p${i}`, storyId: busy.id }),
      ),
    });
    const { unmount } = renderAt(`/stories/${story.id}`);
    expect(await screen.findByText(art.storyPictures.empty)).toBeInTheDocument();
    unmount();
    renderAt(`/stories/${busy.id}`);
    await screen.findByRole('region', { name: art.storyPictures.heading });
    await waitFor(() => expect(shown(art.storyPictures.heading)).toHaveLength(STRIP_SIZE));
    expect(strip(art.storyPictures.heading).getByText(art.strip.more)).toBeInTheDocument();
  });

  it('shows a character’s pictures on the profile, and adds one with the story and the character chosen', async () => {
    const story = makeStory();
    const mira = makeCharacter(story.id, { name: 'Mira' });
    api = fakeApi({
      stories: [story],
      characters: [mira],
      pictures: [
        makePicture({
          title: 'mira',
          kind: 'character',
          storyId: story.id,
          storyTitle: 'Lighthouse',
          characterId: mira.id,
          characterName: 'Mira',
        }),
        makePicture({ title: 'not her', kind: 'cover', storyId: story.id }),
      ],
    });
    renderAt(`/stories/${story.id}/characters/${mira.id}`);
    const heading = art.characterPictures.heading;
    await screen.findByRole('region', { name: heading });
    await waitFor(() => expect(shown(heading)).toEqual(['Mira']));
    expect(strip(heading).queryByText('Lighthouse')).not.toBeInTheDocument();
    expect(strip(heading).getAllByText('Mira')).toHaveLength(1);
    expect(strip(heading).getByRole('link', { name: art.strip.add })).toHaveAttribute(
      'href',
      `/art?story=${story.id}&character=${mira.id}#add-picture`,
    );
  });

  it('says why when the pictures cannot be read, and the rest of the page carries on', async () => {
    const story = makeStory({ title: 'Lighthouse' });
    api = fakeApi({ stories: [story] });
    api.failAt('/api/art', { status: 500, body: { error: 'Could not read Art Grab.' } });
    renderAt(`/stories/${story.id}`);
    await screen.findByRole('heading', { level: 1, name: 'Lighthouse' });
    expect(await strip(art.storyPictures.heading).findByRole('alert')).toHaveTextContent(
      'Could not read Art Grab.',
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Lighthouse' })).toBeInTheDocument();
    expect(strip(art.storyPictures.heading).getByRole('link', { name: art.strip.add })).toBeInTheDocument();
  });

  it('says it is fetching while it waits', async () => {
    const story = makeStory();
    api = fakeApi({ stories: [story] });
    renderAt(`/stories/${story.id}`);
    expect(await screen.findByText(art.strip.loading)).toHaveAttribute('role', 'status');
  });
});
