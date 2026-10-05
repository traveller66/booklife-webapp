import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { notebook } from '../content/site';
import { NOTE_ADDED } from '../lib/notes';
import { fakeApi, makeStory, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

const copy = notebook.jot;

/** Jot, as it sits in the header of the whole site. */
const open = () => {
  fireEvent.click(screen.getByRole('button', { name: copy.button }));
  return within(screen.getByRole('dialog', { name: copy.heading }));
};
const posts = (api: FakeApi) => api.calls.filter((c) => c.method === 'POST' && c.url === '/api/notes');

describe('JotButton', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
    vi.restoreAllMocks();
  });

  it('opens from the header of any page, saves a note with its tags, and offers the way to it', async () => {
    api = fakeApi();
    renderAt('/about');
    const jot = open();
    expect(jot.getByLabelText(copy.bodyLabel)).toHaveFocus();
    expect(jot.queryByLabelText(copy.tieToStory)).not.toBeInTheDocument();
    fireEvent.change(jot.getByLabelText(copy.bodyLabel), { target: { value: 'A lighthouse keeper.' } });
    fireEvent.change(jot.getByLabelText(copy.tagsLabel), { target: { value: 'People, sea' } });
    fireEvent.click(jot.getByRole('button', { name: copy.submit }));
    await waitFor(() => expect(jot.getByRole('status')).toHaveTextContent(copy.saved));
    expect(posts(api)).toEqual([
      {
        method: 'POST',
        url: '/api/notes',
        body: { body: 'A lighthouse keeper.', tags: ['people', 'sea'], storyId: null },
      },
    ]);
    expect(jot.getByRole('link', { name: copy.open })).toHaveAttribute(
      'href',
      `/notebook/${api.notes[0]!.id}`,
    );
    // Ready for the next thought.
    expect(jot.getByLabelText(copy.bodyLabel)).toHaveValue('');
    expect(jot.getByLabelText(copy.tagsLabel)).toHaveValue('');
  });

  it('ties the note to the story open now, unless the writer says not', async () => {
    const story = makeStory({ title: 'Earthsea' });
    api = fakeApi({ stories: [story] });
    renderAt(`/stories/${story.id}`);
    let jot = open();
    const tie = jot.getByLabelText(copy.tieToStory);
    expect(tie).toBeChecked();
    fireEvent.change(jot.getByLabelText(copy.bodyLabel), { target: { value: 'On the story.' } });
    fireEvent.click(jot.getByRole('button', { name: copy.submit }));
    await waitFor(() => expect(posts(api)).toHaveLength(1));
    expect(posts(api)[0]!.body).toMatchObject({ storyId: story.id });

    fireEvent.click(jot.getByLabelText(copy.tieToStory));
    fireEvent.change(jot.getByLabelText(copy.bodyLabel), { target: { value: 'Not on it.' } });
    fireEvent.click(jot.getByRole('button', { name: copy.submit }));
    await waitFor(() => expect(posts(api)).toHaveLength(2));
    expect(posts(api)[1]!.body).toMatchObject({ storyId: null });

    // Opened again, it ties by default again.
    fireEvent.click(jot.getByRole('button', { name: copy.close }));
    jot = open();
    expect(jot.getByLabelText(copy.tieToStory)).toBeChecked();
  });

  it('refuses an empty note, and too many tags, without calling the server', async () => {
    api = fakeApi();
    renderAt('/');
    const jot = open();
    fireEvent.click(jot.getByRole('button', { name: copy.submit }));
    expect(await jot.findByRole('alert')).toHaveTextContent(notebook.newNote.needsWords);
    expect(jot.getByLabelText(copy.bodyLabel)).toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(jot.getByLabelText(copy.bodyLabel), { target: { value: 'Words.' } });
    fireEvent.change(jot.getByLabelText(copy.tagsLabel), {
      target: { value: Array.from({ length: 21 }, (_, i) => `t${i}`).join(',') },
    });
    fireEvent.click(jot.getByRole('button', { name: copy.submit }));
    await waitFor(() => expect(jot.getByRole('alert')).toHaveTextContent('A note has at most 20 tags.'));
    expect(posts(api)).toHaveLength(0);
  });

  it('shows the server’s refusal, and says when the workshop is out of reach', async () => {
    api = fakeApi();
    renderAt('/');
    const jot = open();
    fireEvent.change(jot.getByLabelText(copy.bodyLabel), { target: { value: 'Words.' } });
    api.fail({ status: 400, body: { error: 'No.', issues: [{ path: 'body', message: 'Refused here.' }] } });
    fireEvent.click(jot.getByRole('button', { name: copy.submit }));
    expect(await jot.findByRole('alert')).toHaveTextContent('Refused here.');
    api.fail('unreachable');
    fireEvent.click(jot.getByRole('button', { name: copy.submit }));
    await waitFor(() => expect(jot.getByRole('alert')).toHaveTextContent(/Out of Reach/));
    expect(jot.getByLabelText(copy.bodyLabel)).toHaveValue('Words.');
  });

  it('tells the page a note was added', async () => {
    api = fakeApi();
    const heard = vi.fn();
    window.addEventListener(NOTE_ADDED, heard);
    renderAt('/');
    const jot = open();
    fireEvent.change(jot.getByLabelText(copy.bodyLabel), { target: { value: 'Words.' } });
    fireEvent.click(jot.getByRole('button', { name: copy.submit }));
    await waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
    window.removeEventListener(NOTE_ADDED, heard);
  });

  it('closes on its Close button, on the backdrop, and when the page changes', async () => {
    api = fakeApi();
    const { router } = renderAt('/');
    let jot = open();
    const dialog = screen.getByRole('dialog', { name: copy.heading });
    fireEvent.click(jot.getByRole('button', { name: copy.close }));
    expect(dialog).not.toHaveAttribute('open');
    jot = open();
    fireEvent.click(jot.getByLabelText(copy.bodyLabel)); // a click inside stays inside
    expect(dialog).toHaveAttribute('open');
    fireEvent.click(dialog); // the backdrop is the dialog itself
    expect(dialog).not.toHaveAttribute('open');
    open();
    await act(async () => {
      await router.navigate('/about');
    });
    expect(dialog).not.toHaveAttribute('open');
  });

  it('has no axe violations while open', async () => {
    api = fakeApi();
    const { container } = renderAt('/about');
    open();
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
