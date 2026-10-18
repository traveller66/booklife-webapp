import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { art, editor, stories as copy } from '../content/site';
import { fakeApi, makeChapter, makeCharacter, makeScene, makeStory, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

/**
 * The editor shell and its first view, the overview: the story loads once,
 * the rail shows the book's size, and the story form saves, puts away and
 * deletes as before, now with a target length.
 */
describe('StoryPage', () => {
  let api: FakeApi;
  /** The story's own form: the world section below it has a status line of its own. */
  const storyForm = () => within(screen.getByRole('form', { name: 'Edit the story' }));

  afterEach(() => {
    api?.restore();
  });

  const open = async (overrides: Partial<ReturnType<typeof makeStory>> = {}) => {
    const story = makeStory({ title: 'The Mossy Glade', synopsis: 'A pixie clears the mist.', ...overrides });
    api = fakeApi([story]);
    const rendered = renderAt(`/stories/${story.id}`);
    // Up to 5 s, not the default 1 s: the first test in the file also pays for
    // loading the page's code, which under the full parallel run can take longer.
    const wait = { timeout: 5000 };
    await screen.findByRole('heading', { level: 1, name: story.title }, wait);
    // The cast and its map load after the story; wait for them so later calls are predictable.
    await screen.findByText('A map needs two characters', { exact: false }, wait);
    await screen.findByText(art.storyPictures.empty, {}, wait);
    return { story, ...rendered };
  };

  it('opens the story in the editor, with the rail, and its fields filled in', async () => {
    const { story } = await open({ kind: 'childrens_book', status: 'drafting', targetWords: 20000 });
    expect(screen.getByText(editor.eyebrow)).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: editor.nav.label })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: editor.nav.overview })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByLabelText(copy.story.titleLabel)).toHaveValue('The Mossy Glade');
    expect(screen.getByLabelText(copy.story.kindLabel)).toHaveValue('childrens_book');
    expect(screen.getByLabelText(copy.story.statusLabel)).toHaveValue('drafting');
    expect(screen.getByLabelText(copy.story.synopsisLabel)).toHaveValue('A pixie clears the mist.');
    expect(screen.getByLabelText(copy.story.targetLabel)).toHaveValue('20000');
    expect(screen.getByRole('link', { name: copy.story.back })).toHaveAttribute('href', '/stories');
    expect(api.calls[0]).toEqual({ method: 'GET', url: `/api/stories/${story.id}` });
    expect(api.calls).toContainEqual({ method: 'GET', url: `/api/stories/${story.id}/manuscript` });
    expect(await screen.findByText('0% of 20,000 target')).toBeInTheDocument();
  });

  it('shows the book’s size on the rail from the manuscript, and keeps it after a save', async () => {
    const story = makeStory({ title: 'Mist' });
    const chapter = makeChapter(story.id, { title: 'One' });
    api = fakeApi({
      stories: [story],
      chapters: [chapter],
      scenes: [makeScene(chapter, { body: 'one two three' })],
    });
    renderAt(`/stories/${story.id}`);
    expect(await screen.findByText('1 chapter')).toBeInTheDocument();
    expect(await screen.findByText('1 scene')).toBeInTheDocument();
    expect(screen.getByText('3 words', { exact: false })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(copy.story.targetLabel), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: copy.story.save }));
    expect(await screen.findByText('25% of 12 target')).toBeInTheDocument();
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/stories/${story.id}`,
      body: { targetWords: 12 },
    });
  });

  it('saves only what changed, and says so', async () => {
    const { story } = await open();
    fireEvent.change(screen.getByLabelText(copy.story.titleLabel), {
      target: { value: '  Mist and Light ' },
    });
    fireEvent.change(screen.getByLabelText(copy.story.statusLabel), { target: { value: 'revising' } });
    fireEvent.click(screen.getByRole('button', { name: copy.story.save }));
    await screen.findByRole('heading', { level: 1, name: 'Mist and Light' });
    expect(storyForm().getByRole('status')).toHaveTextContent(copy.story.saved);
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/stories/${story.id}`,
      body: { title: 'Mist and Light', status: 'revising' },
    });
  });

  it('says when nothing changed, without calling the server', async () => {
    await open();
    const before = api.calls.length;
    fireEvent.click(screen.getByRole('button', { name: copy.story.save }));
    await waitFor(() => expect(storyForm().getByRole('status')).toHaveTextContent(copy.story.nothingToSave));
    expect(api.calls).toHaveLength(before);
  });

  it('refuses an emptied title or an unreadable target locally, and shows the server’s issues otherwise', async () => {
    await open();
    fireEvent.change(screen.getByLabelText(copy.story.titleLabel), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: copy.story.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A story needs a title.');
    fireEvent.change(screen.getByLabelText(copy.story.titleLabel), { target: { value: 'Fine' } });
    fireEvent.change(screen.getByLabelText(copy.story.targetLabel), { target: { value: 'lots' } });
    fireEvent.click(screen.getByRole('button', { name: copy.story.save }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(copy.story.targetInvalid));
    expect(api.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);

    api.fail({
      status: 400,
      body: { error: 'Refused.', issues: [{ path: 'synopsis', message: 'Too long.' }] },
    });
    fireEvent.change(screen.getByLabelText(copy.story.targetLabel), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: copy.story.save }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Too long.'));
  });

  it('puts the story away and brings it back', async () => {
    const { story } = await open();
    fireEvent.click(screen.getByRole('button', { name: copy.story.archive }));
    expect(await screen.findByRole('button', { name: copy.story.unarchive })).toBeInTheDocument();
    expect(screen.getByText(copy.story.archivedNote)).toBeInTheDocument();
    expect(storyForm().getByRole('status')).toHaveTextContent(copy.story.saved);
    expect(screen.getByText(copy.putAway)).toBeInTheDocument();
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/stories/${story.id}`,
      body: { archived: true },
    });
    fireEvent.click(screen.getByRole('button', { name: copy.story.unarchive }));
    expect(await screen.findByRole('button', { name: copy.story.archive })).toBeInTheDocument();
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/stories/${story.id}`,
      body: { archived: false },
    });
  });

  it('asks before deleting, can be talked out of it, and goes back to the shelf after', async () => {
    const { story, router } = await open();
    fireEvent.click(screen.getByRole('button', { name: copy.story.delete }));
    const dialog = screen.getByRole('dialog', { name: copy.story.confirm.heading });
    expect(dialog).toHaveAttribute('open');
    fireEvent.click(screen.getByRole('button', { name: copy.story.confirm.cancel }));
    expect(dialog).not.toHaveAttribute('open');
    expect(api.calls.filter((c) => c.method === 'DELETE')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: copy.story.delete }));
    fireEvent.click(screen.getByRole('button', { name: copy.story.confirm.confirm }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/stories'));
    expect(api.calls.at(-1)).toEqual({ method: 'DELETE', url: `/api/stories/${story.id}` });
    expect(api.stories).toEqual([]);
  });

  it('keeps the cast as sketches by default, and deletes them too only when that is chosen', async () => {
    const { story, router } = await open();
    api.characters.push(makeCharacter(story.id, { name: 'Wren' }));
    fireEvent.click(screen.getByRole('button', { name: copy.story.delete }));
    const dialog = screen.getByRole('dialog', { name: copy.story.confirm.heading });
    const keep = within(dialog).getByRole('radio', { name: copy.story.confirm.keepCast });
    const remove = within(dialog).getByRole('radio', { name: copy.story.confirm.deleteCast });
    expect(keep).toBeChecked();
    expect(remove).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: copy.story.confirm.confirm }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/stories'));
    expect(api.calls.at(-1)).toEqual({ method: 'DELETE', url: `/api/stories/${story.id}` });
    expect(api.characters.map((c) => [c.name, c.storyId])).toEqual([['Wren', null]]);
  });

  it('sends the choice to delete the cast too, when it is made', async () => {
    const { story, router } = await open();
    api.characters.push(makeCharacter(story.id, { name: 'Wren' }));
    fireEvent.click(screen.getByRole('button', { name: copy.story.delete }));
    const dialog = screen.getByRole('dialog', { name: copy.story.confirm.heading });
    fireEvent.click(within(dialog).getByRole('radio', { name: copy.story.confirm.deleteCast }));
    expect(within(dialog).getByRole('radio', { name: copy.story.confirm.deleteCast })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: copy.story.confirm.confirm }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/stories'));
    expect(api.calls.at(-1)).toEqual({
      method: 'DELETE',
      url: `/api/stories/${story.id}?characters=delete`,
    });
    expect(api.characters).toEqual([]);
  });

  it('shows the problem when a delete fails, and stays on the page', async () => {
    const { router } = await open();
    api.fail({ status: 500, body: { error: 'Could not delete the story.' } });
    fireEvent.click(screen.getByRole('button', { name: copy.story.delete }));
    fireEvent.click(screen.getByRole('button', { name: copy.story.confirm.confirm }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete the story.');
    expect(router.state.location.pathname).not.toBe('/stories');
  });

  it('shows the story’s cast below the story, once the story has loaded', async () => {
    const { story } = await open();
    expect(await screen.findByRole('heading', { level: 2, name: 'The Cast' })).toBeInTheDocument();
    expect(await screen.findByText('No one yet.', { exact: false })).toBeInTheDocument();
    expect(
      api.calls
        .map((c) => c.url)
        .filter((u) => u !== '/api/auth/session')
        .sort(),
    ).toEqual(
      [
        `/api/stories/${story.id}`,
        `/api/stories/${story.id}/characters`,
        `/api/stories/${story.id}/manuscript`,
        `/api/stories/${story.id}/relationships`,
        '/api/worlds',
        `/api/art?storyId=${story.id}`,
      ].sort(),
    );
  });

  it('moves between the views without loading the story again', async () => {
    const { story, router } = await open();
    fireEvent.click(screen.getByRole('link', { name: editor.nav.manuscript }));
    expect(
      await screen.findByRole('heading', { level: 2, name: editor.manuscript.heading }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/stories/${story.id}/manuscript`);
    expect(screen.getByRole('heading', { level: 1, name: story.title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: editor.nav.corkboard }));
    expect(
      await screen.findByRole('heading', { level: 2, name: editor.corkboard.heading }),
    ).toBeInTheDocument();
    expect(api.calls.filter((c) => c.url === `/api/stories/${story.id}`)).toHaveLength(1);
    expect(api.calls.filter((c) => c.url === `/api/stories/${story.id}/manuscript`)).toHaveLength(1);
  });

  it('shows the manuscript’s own failure in the view, with a retry when the backend was out of reach', async () => {
    const story = makeStory({ title: 'Mist' });
    api = fakeApi([story]);
    const originalFetch = fetch;
    let manuscriptCalls = 0;
    // Only the manuscript request fails, the first time.
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/manuscript') && manuscriptCalls++ === 0)
        throw new TypeError('Failed to fetch');
      return originalFetch(input, init);
    }) as typeof fetch;
    renderAt(`/stories/${story.id}/manuscript`);
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.unreachable.heading);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(editor.manuscript.empty)).toBeInTheDocument();
    globalThis.fetch = originalFetch;
  });

  it('says plainly when there is no story at the address', async () => {
    api = fakeApi([]);
    renderAt('/stories/00000000-0000-4000-8000-999999999999');
    expect(await screen.findByRole('heading', { level: 1, name: copy.story.notFound })).toBeInTheDocument();
    const back = screen.getAllByRole('link', { name: copy.story.back });
    expect(back.length).toBeGreaterThanOrEqual(1);
    for (const link of back) expect(link).toHaveAttribute('href', '/stories');
    expect(screen.queryByRole('navigation', { name: editor.nav.label })).not.toBeInTheDocument();
  });

  it('shows the out-of-reach notice when no backend answers, and the server’s message on other failures', async () => {
    api = fakeApi([]);
    api.fail('unreachable');
    renderAt('/stories/00000000-0000-4000-8000-000000000001');
    expect(
      await screen.findByRole('heading', { level: 2, name: copy.unreachable.heading }),
    ).toBeInTheDocument();
    api.fail({ status: 500, body: { error: 'Could not read the story.' } });
    fireEvent.click(screen.getByRole('button', { name: copy.unreachable.retry }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the story.');
  });
});
