import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { notebook as copy, stories as storyCopy } from '../content/site';
import { NOTE_ADDED } from '../lib/notes';
import { fakeApi, makeNote, makeStory, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

/** The notes listed, by the names their links carry. */
const listed = () =>
  within(screen.getByRole('region', { name: copy.list.heading }))
    .queryAllByRole('heading', { level: 3 })
    .map((h) => h.textContent);
const form = () => within(screen.getByRole('form', { name: copy.newNote.heading }));
const posts = (api: FakeApi) => api.calls.filter((c) => c.method === 'POST' && c.url === '/api/notes');

describe('NotebookPage', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  it('lists the notes with their tags as filters, and a way back to the workshop', async () => {
    api = fakeApi({
      notes: [
        makeNote({ title: 'harbour', body: 'A dragon sleeps.', tags: ['dragons', 'sea'] }),
        makeNote({ body: 'Bread and salt.', tags: ['sea'] }),
      ],
    });
    renderAt('/notebook');
    expect(screen.getByRole('heading', { level: 1, name: copy.list.heading })).toBeInTheDocument();
    expect(screen.getByText(copy.list.loading)).toHaveAttribute('role', 'status');
    await waitFor(() => expect(listed()).toEqual(['Harbour', 'Bread and salt.']));
    expect(await screen.findByRole('button', { name: 'sea 2' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'dragons 1' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: copy.list.back })).toHaveAttribute('href', '/#tools');
    expect(screen.queryByRole('button', { name: copy.search.clear })).not.toBeInTheDocument();
  });

  it('says there is nothing yet', async () => {
    api = fakeApi();
    renderAt('/notebook');
    expect(await screen.findByText(copy.list.empty)).toBeInTheDocument();
  });

  it('searches, keeping the words in the address, and says when nothing matches', async () => {
    api = fakeApi({ notes: [makeNote({ body: 'A dragon sleeps.' }), makeNote({ body: 'Bread and salt.' })] });
    const { router } = renderAt('/notebook');
    await waitFor(() => expect(listed()).toHaveLength(2));
    fireEvent.change(screen.getByLabelText(copy.search.label), { target: { value: '  dragons ' } });
    fireEvent.click(screen.getByRole('button', { name: copy.search.submit }));
    await waitFor(() => expect(listed()).toEqual(['A dragon sleeps.']));
    expect(router.state.location.search).toBe('?q=dragons');
    expect(api.calls).toContainEqual({ method: 'GET', url: '/api/notes?q=dragons' });
    fireEvent.change(screen.getByLabelText(copy.search.label), { target: { value: 'unicorns' } });
    fireEvent.click(screen.getByRole('button', { name: copy.search.submit }));
    expect(await screen.findByText(copy.list.noMatch)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: copy.search.clear }));
    await waitFor(() => expect(listed()).toHaveLength(2));
    expect(router.state.location.search).toBe('');
    expect(screen.getByLabelText(copy.search.label)).toHaveValue('');
  });

  it('opens a search from the address, and filters by a tag, pressed and pressed again', async () => {
    api = fakeApi({
      notes: [makeNote({ body: 'North wind.', tags: ['north'] }), makeNote({ body: 'South sea.' })],
    });
    const { router } = renderAt('/notebook?q=north');
    await waitFor(() => expect(listed()).toEqual(['North wind.']));
    expect(screen.getByLabelText(copy.search.label)).toHaveValue('north');
    await act(async () => {
      await router.navigate('/notebook');
    });
    const chip = await screen.findByRole('button', { name: 'north 1' });
    fireEvent.click(chip);
    await waitFor(() => expect(router.state.location.search).toBe('?tag=north'));
    await waitFor(() => expect(listed()).toEqual(['North wind.']));
    expect(screen.getByRole('button', { name: 'north 1' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'north 1' }));
    await waitFor(() => expect(listed()).toHaveLength(2));
  });

  it('shows a story’s notes, names the story, and ties a new note to it', async () => {
    const story = makeStory({ title: 'a wizard of earthsea' });
    api = fakeApi({
      stories: [story],
      notes: [
        makeNote({ body: 'On the story.', storyId: story.id, storyTitle: story.title }),
        makeNote({ body: 'Not.' }),
      ],
    });
    renderAt(`/notebook?story=${story.id}`);
    await waitFor(() => expect(listed()).toEqual(['On the story.']));
    expect(await screen.findByText('A Wizard of Earthsea', { selector: 'strong' })).toBeInTheDocument();
    await waitFor(() => expect(form().getByLabelText(copy.newNote.storyLabel)).toHaveValue(story.id));
    fireEvent.change(form().getByLabelText(copy.newNote.bodyLabel), { target: { value: 'Another.' } });
    fireEvent.click(form().getByRole('button', { name: copy.newNote.submit }));
    await waitFor(() => expect(posts(api)).toHaveLength(1));
    expect(posts(api)[0]!.body).toMatchObject({ body: 'Another.', storyId: story.id });
    await waitFor(() => expect(listed()).toEqual(['Another.', 'On the story.']));
  });

  it('adds a note from the form with every field, clears it, and lists it', async () => {
    api = fakeApi();
    renderAt('/notebook');
    await screen.findByText(copy.list.empty);
    fireEvent.change(form().getByLabelText(copy.newNote.bodyLabel), {
      target: { value: 'The tide turns twice.' },
    });
    fireEvent.change(form().getByLabelText(copy.newNote.tagsLabel), { target: { value: 'Sea, tides' } });
    fireEvent.change(form().getByLabelText(copy.newNote.titleLabel), { target: { value: 'Tides' } });
    fireEvent.change(form().getByLabelText(copy.newNote.sourceLabel), {
      target: { value: 'Harbourmaster, p. 3' },
    });
    fireEvent.click(form().getByRole('button', { name: copy.newNote.submit }));
    await waitFor(() => expect(form().getByRole('status')).toHaveTextContent(copy.newNote.added));
    expect(posts(api)[0]!.body).toEqual({
      title: 'Tides',
      body: 'The tide turns twice.',
      source: 'Harbourmaster, p. 3',
      tags: ['sea', 'tides'],
      storyId: null,
    });
    await waitFor(() => expect(listed()).toEqual(['Tides']));
    expect(form().getByLabelText(copy.newNote.bodyLabel)).toHaveValue('');
    expect(form().getByLabelText(copy.newNote.tagsLabel)).toHaveValue('');
    fireEvent.change(form().getByLabelText(copy.newNote.bodyLabel), { target: { value: 'x' } });
    expect(form().getByRole('status')).toBeEmptyDOMElement();
  });

  it('refuses an empty note and too many tags without calling the server, and shows the server’s refusal', async () => {
    api = fakeApi();
    renderAt('/notebook');
    await screen.findByText(copy.list.empty);
    fireEvent.click(form().getByRole('button', { name: copy.newNote.submit }));
    expect(await form().findByRole('alert')).toHaveTextContent(copy.newNote.needsWords);
    expect(form().getByLabelText(copy.newNote.bodyLabel)).toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(form().getByLabelText(copy.newNote.bodyLabel), { target: { value: 'Words.' } });
    fireEvent.change(form().getByLabelText(copy.newNote.tagsLabel), {
      target: { value: Array.from({ length: 21 }, (_, i) => `t${i}`).join(',') },
    });
    fireEvent.click(form().getByRole('button', { name: copy.newNote.submit }));
    await waitFor(() => expect(form().getByRole('alert')).toHaveTextContent('A note has at most 20 tags.'));
    expect(posts(api)).toHaveLength(0);
    fireEvent.change(form().getByLabelText(copy.newNote.tagsLabel), { target: { value: '' } });
    api.fail({ status: 400, body: { error: 'No.', issues: [{ path: 'body', message: 'Refused here.' }] } });
    fireEvent.click(form().getByRole('button', { name: copy.newNote.submit }));
    await waitFor(() => expect(form().getByRole('alert')).toHaveTextContent('Refused here.'));
  });

  it('reads the list again when Jot adds a note', async () => {
    api = fakeApi();
    renderAt('/notebook');
    await screen.findByText(copy.list.empty);
    api.notes.push(makeNote({ body: 'Jotted elsewhere.' }));
    act(() => {
      window.dispatchEvent(new Event(NOTE_ADDED));
    });
    await waitFor(() => expect(listed()).toEqual(['Jotted elsewhere.']));
  });

  it('says when the server held some notes back', async () => {
    api = fakeApi({ notes: Array.from({ length: 201 }, (_, i) => makeNote({ body: `Note ${i}` })) });
    renderAt('/notebook');
    expect(await screen.findByText(copy.list.more)).toBeInTheDocument();
    expect(listed()).toHaveLength(200);
  });

  it('works without its helpers: no tags and no shelf, the notes still listed', async () => {
    api = fakeApi({ stories: [makeStory()], notes: [makeNote({ body: 'Still here.', tags: ['kept'] })] });
    api.failAt('/api/notes/tags', { status: 500, body: { error: 'Could not read the tags.' } });
    api.failAt('/api/stories', 'unreachable');
    renderAt('/notebook');
    await waitFor(() => expect(listed()).toEqual(['Still here.']));
    expect(screen.queryByRole('button', { name: 'kept 1' })).not.toBeInTheDocument();
    expect(form().getAllByRole('option')).toHaveLength(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the out-of-reach notice, with the form held back, and the message on other failures', async () => {
    api = fakeApi();
    api.fail('unreachable');
    renderAt('/notebook');
    expect(
      await screen.findByRole('heading', { level: 2, name: storyCopy.unreachable.heading }),
    ).toBeInTheDocument();
    expect(form().getByRole('button', { name: copy.newNote.submit })).toBeDisabled();
    api.fail({ status: 500, body: { error: 'Could not read the notebook.' } });
    fireEvent.click(screen.getByRole('button', { name: storyCopy.unreachable.retry }));
    await waitFor(() =>
      expect(screen.getAllByRole('alert').map((a) => a.textContent)).toContain(
        'Could not read the notebook.',
      ),
    );
  });

  it('has no axe violations with notes, tags and a filter', async () => {
    const story = makeStory({ title: 'Earthsea' });
    api = fakeApi({
      stories: [story],
      notes: [
        makeNote({
          title: 'Harbour',
          body: 'A dragon.',
          tags: ['dragons'],
          storyId: story.id,
          storyTitle: 'Earthsea',
        }),
      ],
    });
    const { container } = renderAt(`/notebook?tag=dragons`);
    await waitFor(() => expect(listed()).toEqual(['Harbour']));
    await screen.findByRole('button', { name: 'dragons 1' });
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
