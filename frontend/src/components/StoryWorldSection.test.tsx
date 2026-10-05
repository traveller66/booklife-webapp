import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { art, stories, worlds as copy } from '../content/site';
import type { Story } from '../lib/stories';
import { fakeApi, makeStory, makeWorld, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';
import { StoryWorldSection } from './StoryWorldSection';

/**
 * The world section on a story's overview, through the whole editor: the
 * story loads, then the writer's worlds, and a choice is saved the moment
 * it changes.
 */
describe('StoryWorldSection', () => {
  let api: FakeApi;
  const earthsea = makeWorld({ name: 'earthsea' });
  const narnia = makeWorld({ name: 'Narnia' });

  afterEach(() => {
    api?.restore();
  });

  const section = () => within(screen.getByRole('region', { name: copy.storyWorld.heading }));

  const open = async (overrides: Partial<Story> = {}, worlds = [earthsea, narnia]) => {
    const story = makeStory({ title: 'A Wizard', ...overrides });
    api = fakeApi({ stories: [story], worlds });
    const rendered = renderAt(`/stories/${story.id}`);
    await screen.findByRole('heading', { level: 1, name: story.title });
    await section().findByLabelText(copy.storyWorld.label);
    // The story's pictures load beside the world; wait for them so later calls are predictable.
    await screen.findByText(art.storyPictures.empty);
    return { story, ...rendered };
  };

  it('offers no world and each of the writer’s worlds, and a way to build one', async () => {
    await open();
    const select = section().getByLabelText(copy.storyWorld.label);
    expect(select).toHaveValue('');
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([copy.storyWorld.none, 'Earthsea', 'Narnia']);
    expect(section().getByRole('link', { name: copy.storyWorld.build })).toHaveAttribute('href', '/worlds');
    expect(section().queryByRole('link', { name: copy.storyWorld.open })).not.toBeInTheDocument();
  });

  it('shows the world already chosen, with a link into it', async () => {
    await open({ worldId: earthsea.id });
    expect(section().getByLabelText(copy.storyWorld.label)).toHaveValue(earthsea.id);
    expect(section().getByRole('link', { name: copy.storyWorld.open })).toHaveAttribute(
      'href',
      `/worlds/${earthsea.id}`,
    );
  });

  it('saves a choice at once, says so, and can take the story out of any world again', async () => {
    const { story } = await open();
    const select = section().getByLabelText(copy.storyWorld.label);
    fireEvent.change(select, { target: { value: narnia.id } });
    await waitFor(() => expect(section().getByRole('status')).toHaveTextContent(copy.storyWorld.saved));
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/stories/${story.id}`,
      body: { worldId: narnia.id },
    });
    expect(select).toHaveValue(narnia.id);
    expect(section().getByRole('link', { name: copy.storyWorld.open })).toHaveAttribute(
      'href',
      `/worlds/${narnia.id}`,
    );

    fireEvent.change(select, { target: { value: '' } });
    await waitFor(() => expect(api.calls.at(-1)).toMatchObject({ body: { worldId: null } }));
    await waitFor(() => expect(select).toHaveValue(''));
    expect(api.stories[0]?.worldId).toBeNull();
  });

  it('does nothing when the choice has not changed', async () => {
    await open({ worldId: earthsea.id });
    const before = api.calls.length;
    fireEvent.change(section().getByLabelText(copy.storyWorld.label), { target: { value: earthsea.id } });
    expect(api.calls).toHaveLength(before);
  });

  it('shows the server’s refusal and keeps the story as it was', async () => {
    await open();
    api.fail({
      status: 400,
      body: { error: 'Refused.', issues: [{ path: 'worldId', message: 'That world does not exist.' }] },
    });
    fireEvent.change(section().getByLabelText(copy.storyWorld.label), { target: { value: narnia.id } });
    expect(await section().findByRole('alert')).toHaveTextContent('That world does not exist.');
    expect(section().getByLabelText(copy.storyWorld.label)).toHaveValue('');
  });

  it('offers a retry when the worlds cannot be reached, and loads them after', async () => {
    const story = makeStory({ title: 'A Wizard' });
    api = fakeApi({ stories: [story], worlds: [earthsea] });
    api.fail('unreachable');
    render(
      <MemoryRouter>
        <StoryWorldSection story={story} onSaved={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByText(copy.storyWorld.loading)).toHaveAttribute('role', 'status');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(stories.unreachable.heading);
    api.fail('ok');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText(copy.storyWorld.label)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows any other failure without a retry', async () => {
    const story = makeStory({ title: 'A Wizard' });
    api = fakeApi({ stories: [story] });
    api.fail({ status: 500, body: { error: 'Could not read the worlds.' } });
    render(
      <MemoryRouter>
        <StoryWorldSection story={story} onSaved={() => {}} />
      </MemoryRouter>,
    );
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not read the worlds.');
    expect(within(alert).queryByRole('button')).not.toBeInTheDocument();
  });
});
