import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { notebook as copy, stories as storyCopy } from '../content/site';
import { fakeApi, makeNote, makeStory, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

const editor = () => within(screen.getByRole('form', { name: 'Edit the note' }));
const patches = (api: FakeApi) => api.calls.filter((c) => c.method === 'PATCH');

describe('NotePage', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  it('opens the note with every field, its story linked, and a way back to the notebook', async () => {
    const story = makeStory({ title: 'a wizard of earthsea' });
    const note = makeNote({
      title: 'harbour',
      body: 'A dragon sleeps.',
      source: 'Dragon lore, p. 3',
      tags: ['dragons', 'sea'],
      storyId: story.id,
      storyTitle: story.title,
    });
    api = fakeApi({ stories: [story], notes: [note] });
    renderAt(`/notebook/${note.id}`);
    expect(screen.getByRole('status')).toHaveTextContent(copy.note.loading);
    expect(await screen.findByRole('heading', { level: 1, name: 'Harbour' })).toBeInTheDocument();
    expect(editor().getByLabelText(copy.newNote.bodyLabel)).toHaveValue('A dragon sleeps.');
    expect(editor().getByLabelText(copy.newNote.titleLabel)).toHaveValue('harbour');
    expect(editor().getByLabelText(copy.newNote.sourceLabel)).toHaveValue('Dragon lore, p. 3');
    expect(editor().getByLabelText(copy.newNote.tagsLabel)).toHaveValue('dragons, sea');
    await waitFor(() => expect(editor().getByLabelText(copy.newNote.storyLabel)).toHaveValue(story.id));
    expect(screen.getByRole('link', { name: 'A Wizard of Earthsea' })).toHaveAttribute(
      'href',
      `/stories/${story.id}`,
    );
    expect(screen.getByRole('link', { name: copy.note.back })).toHaveAttribute('href', '/notebook');
    // The source is text, never a link: nothing on the page leads off the site.
    expect(screen.queryByRole('link', { name: /Dragon lore/ })).not.toBeInTheDocument();
  });

  it('is named by its first line when it has no title', async () => {
    const note = makeNote({ body: 'the tide turns twice.\nMore.' });
    api = fakeApi({ notes: [note] });
    renderAt(`/notebook/${note.id}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'the tide turns twice.' }),
    ).toBeInTheDocument();
  });

  it('saves only what changed, cleans the tags, and says so; or that nothing changed', async () => {
    const note = makeNote({ body: 'A dragon.', tags: ['dragons'] });
    api = fakeApi({ notes: [note] });
    renderAt(`/notebook/${note.id}`);
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click(editor().getByRole('button', { name: copy.note.save }));
    expect(await editor().findByText(copy.note.nothingToSave)).toBeInTheDocument();
    expect(patches(api)).toHaveLength(0);

    fireEvent.change(editor().getByLabelText(copy.newNote.titleLabel), { target: { value: 'Harbour' } });
    fireEvent.change(editor().getByLabelText(copy.newNote.tagsLabel), {
      target: { value: 'Dragons, Old  Map' },
    });
    expect(editor().getByRole('status')).toBeEmptyDOMElement();
    fireEvent.click(editor().getByRole('button', { name: copy.note.save }));
    await waitFor(() => expect(editor().getByRole('status')).toHaveTextContent(copy.note.saved));
    expect(patches(api)).toEqual([
      {
        method: 'PATCH',
        url: `/api/notes/${note.id}`,
        body: { title: 'Harbour', tags: ['dragons', 'old map'] },
      },
    ]);
    expect(screen.getByRole('heading', { level: 1, name: 'Harbour' })).toBeInTheDocument();
    expect(editor().getByLabelText(copy.newNote.tagsLabel)).toHaveValue('dragons, old map');
  });

  it('ties the note to a story and unties it', async () => {
    const story = makeStory({ title: 'Earthsea' });
    const note = makeNote({ body: 'A dragon.' });
    api = fakeApi({ stories: [story], notes: [note] });
    renderAt(`/notebook/${note.id}`);
    await screen.findByRole('heading', { level: 1 });
    await waitFor(() => expect(editor().getAllByRole('option')).toHaveLength(2));
    fireEvent.change(editor().getByLabelText(copy.newNote.storyLabel), { target: { value: story.id } });
    fireEvent.click(editor().getByRole('button', { name: copy.note.save }));
    await waitFor(() => expect(screen.getByRole('link', { name: 'Earthsea' })).toBeInTheDocument());
    fireEvent.change(editor().getByLabelText(copy.newNote.storyLabel), { target: { value: '' } });
    fireEvent.click(editor().getByRole('button', { name: copy.note.save }));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Earthsea' })).not.toBeInTheDocument());
    expect(patches(api).map((c) => c.body)).toEqual([{ storyId: story.id }, { storyId: null }]);
  });

  it('keeps a put-away story as a choice, though the shelf does not list it', async () => {
    const note = makeNote({
      body: 'B',
      storyId: '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f',
      storyTitle: 'put away',
    });
    api = fakeApi({ notes: [note] });
    renderAt(`/notebook/${note.id}`);
    await screen.findByRole('heading', { level: 1 });
    expect(editor().getByRole('option', { name: 'Put Away' })).toBeInTheDocument();
    expect(editor().getByLabelText(copy.newNote.storyLabel)).toHaveValue(note.storyId);
  });

  it('refuses to empty the note or to take too many tags, without calling the server, and shows the server’s refusal', async () => {
    const note = makeNote({ body: 'A dragon.' });
    api = fakeApi({ notes: [note] });
    renderAt(`/notebook/${note.id}`);
    await screen.findByRole('heading', { level: 1 });
    fireEvent.change(editor().getByLabelText(copy.newNote.bodyLabel), { target: { value: '  ' } });
    fireEvent.click(editor().getByRole('button', { name: copy.note.save }));
    expect(await editor().findByRole('alert')).toHaveTextContent(copy.newNote.needsWords);
    fireEvent.change(editor().getByLabelText(copy.newNote.bodyLabel), { target: { value: 'Back.' } });
    fireEvent.change(editor().getByLabelText(copy.newNote.tagsLabel), {
      target: { value: `${'x'.repeat(41)}` },
    });
    fireEvent.click(editor().getByRole('button', { name: copy.note.save }));
    await waitFor(() =>
      expect(editor().getByRole('alert')).toHaveTextContent('A tag is at most 40 characters.'),
    );
    expect(patches(api)).toHaveLength(0);
    fireEvent.change(editor().getByLabelText(copy.newNote.tagsLabel), { target: { value: 'fine' } });
    api.fail({ status: 400, body: { error: 'No.', issues: [{ path: 'tags', message: 'Refused here.' }] } });
    fireEvent.click(editor().getByRole('button', { name: copy.note.save }));
    await waitFor(() => expect(editor().getByRole('alert')).toHaveTextContent('Refused here.'));
  });

  it('deletes after asking, and returns to the notebook; or keeps it', async () => {
    const note = makeNote({ body: 'Gone soon.' });
    api = fakeApi({ notes: [note] });
    const { router } = renderAt(`/notebook/${note.id}`);
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click(editor().getByRole('button', { name: copy.note.delete }));
    const dialog = within(screen.getByRole('dialog', { name: copy.note.confirm.heading }));
    fireEvent.click(dialog.getByRole('button', { name: copy.note.confirm.cancel }));
    expect(api.notes).toHaveLength(1);
    fireEvent.click(editor().getByRole('button', { name: copy.note.delete }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: copy.note.confirm.heading })).getByRole('button', {
        name: copy.note.confirm.confirm,
      }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/notebook'));
    expect(api.notes).toHaveLength(0);
  });

  it('shows the server’s refusal to delete, and stays', async () => {
    const note = makeNote({ body: 'Stays.' });
    api = fakeApi({ notes: [note] });
    renderAt(`/notebook/${note.id}`);
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click(editor().getByRole('button', { name: copy.note.delete }));
    api.fail({ status: 500, body: { error: 'Could not delete the note.' } });
    fireEvent.click(
      within(screen.getByRole('dialog', { name: copy.note.confirm.heading })).getByRole('button', {
        name: copy.note.confirm.confirm,
      }),
    );
    expect(await editor().findByRole('alert')).toHaveTextContent('Could not delete the note.');
    expect(editor().getByRole('button', { name: copy.note.delete })).toBeEnabled();
  });

  it('says there is no such note, for a missing id or one that is not an id', async () => {
    api = fakeApi();
    renderAt('/notebook/7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f');
    expect(await screen.findByRole('heading', { level: 1, name: copy.note.notFound })).toBeInTheDocument();
    api.restore();
    api = fakeApi();
    renderAt('/notebook/..%2Fstories');
    expect(await screen.findAllByRole('heading', { level: 1, name: copy.note.notFound })).not.toHaveLength(0);
  });

  it('shows the out-of-reach notice, and the message on other failures', async () => {
    api = fakeApi();
    api.fail('unreachable');
    renderAt('/notebook/7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f');
    expect(
      await screen.findByRole('heading', { level: 2, name: storyCopy.unreachable.heading }),
    ).toBeInTheDocument();
    api.fail({ status: 500, body: { error: 'Could not read the note.' } });
    fireEvent.click(screen.getByRole('button', { name: storyCopy.unreachable.retry }));
    expect(await screen.findByText('Could not read the note.')).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const note = makeNote({ title: 'Harbour', body: 'A dragon.', tags: ['dragons'] });
    api = fakeApi({ notes: [note] });
    const { container } = renderAt(`/notebook/${note.id}`);
    await screen.findByRole('heading', { level: 1, name: 'Harbour' });
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
