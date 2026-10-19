import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editor } from '../../content/site';
import { recallDraft, rememberDraft } from '../../lib/drafts';
import { AUTOSAVE_DELAY_MS, diffProse } from '../../lib/manuscript';
import { fakeApi, makeChapter, makeCharacter, makeScene, makeStory, type FakeApi } from '../../test/fake-api';
import { renderAt } from '../../test/render';
import { RETRY_DELAYS_MS } from './autosave';

const copy = editor.write;

describe('WriteView', () => {
  let api: FakeApi;

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    api?.restore();
  });

  function book() {
    const story = makeStory({ title: 'Mist' });
    const one = makeChapter(story.id, { position: 1, title: 'One' });
    const two = makeChapter(story.id, { position: 2 });
    const a = makeScene(one, { position: 1, title: 'The lane', body: 'She waited.' });
    const b = makeScene(one, { position: 2, body: 'one two' });
    const c = makeScene(two, { position: 1 });
    const wren = makeCharacter(story.id, { name: 'Wren' });
    api = fakeApi({ stories: [story], characters: [wren], chapters: [one, two], scenes: [a, b, c] });
    return { story, one, two, a, b, c, wren };
  }

  const open = async (storyId: string, sceneId: string) => {
    const rendered = renderAt(`/stories/${storyId}/write/${sceneId}`);
    await screen.findByLabelText(copy.bodyLabel);
    return rendered;
  };

  /** The prose form, told apart from the outline form under it by its name. */
  const prose = (name: string) => within(screen.getByRole('form', { name }));

  it('offers back words this browser kept that the workshop never got, and saves them once restored', async () => {
    const { story, a } = book();
    rememberDraft(a.id, { body: 'She waited. Then the mist came.' });
    await open(story.id, a.id);
    const notice = screen.getByRole('region', { name: copy.recover.heading });
    expect(within(notice).getByText(copy.recover.text, { exact: false })).toBeInTheDocument();
    expect(screen.getByLabelText(copy.bodyLabel)).toHaveValue('She waited.');
    fireEvent.click(within(notice).getByRole('button', { name: copy.recover.restore }));
    expect(screen.queryByRole('region', { name: copy.recover.heading })).not.toBeInTheDocument();
    expect(screen.getByLabelText(copy.bodyLabel)).toHaveValue('She waited. Then the mist came.');
    await act(() => vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS + 50));
    await waitFor(() => expect(prose('The Lane').getByRole('status')).toHaveTextContent(copy.saved));
    expect(api.scenes.find((s) => s.id === a.id)?.body).toBe('She waited. Then the mist came.');
    expect(recallDraft(a.id)).toBeNull();
  });

  it('lets the writer discard kept words, and offers nothing when the server has them already', async () => {
    const { story, a, b } = book();
    rememberDraft(a.id, { body: 'Discarded.' });
    rememberDraft(b.id, { body: 'one two' });
    await open(story.id, a.id);
    const notice = screen.getByRole('region', { name: copy.recover.heading });
    fireEvent.click(within(notice).getByRole('button', { name: copy.recover.discard }));
    expect(screen.queryByRole('region', { name: copy.recover.heading })).not.toBeInTheDocument();
    expect(recallDraft(a.id)).toBeNull();
    expect(screen.getByLabelText(copy.bodyLabel)).toHaveValue('She waited.');
    // Scene 2's kept words are the server's words already: nothing to offer there.
    fireEvent.click(screen.getByRole('link', { name: copy.next }));
    await screen.findByRole('form', { name: 'Scene 2' });
    expect(screen.queryByRole('region', { name: copy.recover.heading })).not.toBeInTheDocument();
  });

  it('says it is trying again when the workshop is away, keeps the words here, and lands them when it is back', async () => {
    const { story, a } = book();
    await open(story.id, a.id);
    api.failAt(`/api/scenes/${a.id}`, 'unreachable');
    fireEvent.change(screen.getByLabelText(copy.bodyLabel), { target: { value: 'She waited. Away.' } });
    await act(() => vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS + 50));
    await waitFor(() => expect(prose('The Lane').getByRole('status')).toHaveTextContent(copy.retrying));
    expect(prose('The Lane').getByRole('alert')).toBeInTheDocument();
    expect(recallDraft(a.id)?.patch.body).toBe('She waited. Away.');
    expect(api.scenes.find((s) => s.id === a.id)?.body).toBe('She waited.');

    api.failAt(`/api/scenes/${a.id}`, 'ok');
    await act(() => vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0] + 50));
    await waitFor(() => expect(prose('The Lane').getByRole('status')).toHaveTextContent(copy.saved));
    expect(api.scenes.find((s) => s.id === a.id)?.body).toBe('She waited. Away.');
    expect(recallDraft(a.id)).toBeNull();
    expect(prose('The Lane').queryByRole('alert')).not.toBeInTheDocument();
  });

  it('opens the scene with its prose, its place in the book, and the scenes either side', async () => {
    const { story, a, b } = book();
    await open(story.id, b.id);
    expect(screen.getByLabelText(copy.titleLabel)).toHaveValue('');
    expect(screen.getByLabelText(copy.bodyLabel)).toHaveValue('one two');
    expect(await screen.findByText('Chapter 1 · Scene 2')).toBeInTheDocument();
    // The writing page itself, not the binder beside it, which names the chapter too.
    const page = document.querySelector<HTMLElement>('section[aria-labelledby="write-heading"]')!;
    expect(within(page).getByText('One')).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Scene 2' })).toBeInTheDocument();
    expect(screen.getByText('2 words', { exact: false })).toHaveTextContent('2 words · 1 page');
    expect(screen.getByRole('link', { name: copy.previous })).toHaveAttribute(
      'href',
      `/stories/${story.id}/write/${a.id}`,
    );
    expect(screen.getByRole('link', { name: copy.next })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/write\//),
    );
    expect(screen.getByRole('link', { name: copy.back })).toHaveAttribute(
      'href',
      `/stories/${story.id}/manuscript`,
    );
    // The Manuscript is the part the writer is in; the page itself is the scene's, marked in the binder.
    expect(screen.getByRole('link', { name: editor.nav.manuscript })).toHaveAttribute('aria-current', 'true');
    const binder = within(screen.getByRole('navigation', { name: 'The Book' }));
    expect(binder.getByRole('link', { name: 'Scene 2' })).toHaveAttribute('aria-current', 'page');
    expect(binder.getByRole('link', { name: 'The Lane' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('button', { name: copy.saveNow })).toBeDisabled();
  });

  it('has no previous link on the first scene', async () => {
    const { story, a } = book();
    await open(story.id, a.id);
    await screen.findByText('Chapter 1 · Scene 1');
    expect(screen.queryByRole('link', { name: copy.previous })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: copy.next })).toBeInTheDocument();
  });

  it('has no next link on the last scene', async () => {
    const { story, c } = book();
    await open(story.id, c.id);
    await screen.findByText('Chapter 2 · Scene 1');
    expect(screen.getByRole('link', { name: copy.previous })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: copy.next })).not.toBeInTheDocument();
  });

  it('counts words as they are typed and saves them a moment after typing stops', async () => {
    const { story, a } = book();
    await open(story.id, a.id);
    await screen.findByText('Chapter 1 · Scene 1');
    fireEvent.change(screen.getByLabelText(copy.bodyLabel), {
      target: { value: 'She waited, and the mist came.' },
    });
    expect(screen.getByText('6 words', { exact: false })).toBeInTheDocument();
    expect(prose('The Lane').getByRole('status')).toHaveTextContent(copy.unsaved);
    expect(screen.getByRole('button', { name: copy.saveNow })).toBeEnabled();
    expect(api.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS + 50);
    });
    await waitFor(() => expect(prose('The Lane').getByRole('status')).toHaveTextContent(copy.saved));
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/scenes/${a.id}`,
      body: { body: 'She waited, and the mist came.' },
    });
    expect(api.scenes.find((s) => s.id === a.id)?.wordCount).toBe(6);
    // The rail follows without another fetch of the tree.
    expect(screen.getByText('8 words', { exact: false })).toBeInTheDocument();
    expect(api.calls.filter((c) => c.url.endsWith('/manuscript'))).toHaveLength(1);
  });

  it('saves at once on Ctrl+S and on the button, title trimmed', async () => {
    const { story, a } = book();
    await open(story.id, a.id);
    fireEvent.change(screen.getByLabelText(copy.titleLabel), { target: { value: '  The lane, at dusk ' } });
    fireEvent.keyDown(screen.getByLabelText(copy.titleLabel), { key: 's', ctrlKey: true });
    await waitFor(() =>
      expect(api.calls.at(-1)).toEqual({
        method: 'PATCH',
        url: `/api/scenes/${a.id}`,
        body: { title: 'The lane, at dusk' },
      }),
    );
    await waitFor(() => expect(prose('The Lane, at Dusk').getByRole('status')).toHaveTextContent(copy.saved));
    fireEvent.change(screen.getByLabelText(copy.bodyLabel), { target: { value: 'More.' } });
    fireEvent.click(screen.getByRole('button', { name: copy.saveNow }));
    await waitFor(() => expect(api.calls.at(-1)?.body).toEqual({ body: 'More.' }));
  });

  it('shows the server’s refusal and keeps the words on screen', async () => {
    const { story, a } = book();
    await open(story.id, a.id);
    api.fail({ status: 400, body: { error: 'Refused.', issues: [{ path: 'body', message: 'Too long.' }] } });
    fireEvent.change(screen.getByLabelText(copy.bodyLabel), { target: { value: 'Kept.' } });
    fireEvent.click(screen.getByRole('button', { name: copy.saveNow }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too long.');
    expect(screen.getByLabelText(copy.bodyLabel)).toHaveValue('Kept.');
    expect(prose('The Lane').getByRole('status')).toHaveTextContent(copy.unsaved);
  });

  it('sends pending words when the page is left before the timer fires', async () => {
    const { story, a } = book();
    const { router } = await open(story.id, a.id);
    fireEvent.change(screen.getByLabelText(copy.bodyLabel), { target: { value: 'Leaving now.' } });
    await act(async () => {
      await router.navigate(`/stories/${story.id}/manuscript`);
    });
    await waitFor(() => expect(api.scenes.find((s) => s.id === a.id)?.body).toBe('Leaving now.'));
  });

  it('edits the scene’s outline under the prose, with the cast to choose from', async () => {
    const { story, a, wren } = book();
    await open(story.id, a.id);
    await screen.findByText('Chapter 1 · Scene 1');
    expect(screen.getByText(copy.about)).toBeInTheDocument();
    const pov = (await screen.findByLabelText(editor.scene.povLabel)) as HTMLSelectElement;
    await waitFor(() =>
      expect([...pov.options].map((o) => o.textContent)).toEqual([editor.scene.povNone, 'Wren']),
    );
    fireEvent.change(pov, { target: { value: wren.id } });
    fireEvent.click(screen.getByRole('button', { name: editor.scene.save }));
    await waitFor(() => expect(api.scenes.find((s) => s.id === a.id)?.povCharacterId).toBe(wren.id));
  });

  it('says plainly when the scene belongs to another story', async () => {
    const { a } = book();
    const other = makeStory({ title: 'Elsewhere' });
    api.stories.push(other);
    renderAt(`/stories/${other.id}/write/${a.id}`);
    expect(await screen.findByRole('heading', { level: 2, name: copy.notFound })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: copy.back })[0]).toHaveAttribute(
      'href',
      `/stories/${other.id}/manuscript`,
    );
  });

  it('says plainly when there is no scene at the address', async () => {
    const { story } = book();
    renderAt(`/stories/${story.id}/write/00000000-0000-4000-8000-999999999999`);
    expect(await screen.findByRole('heading', { level: 2, name: copy.notFound })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: copy.back })[0]).toHaveAttribute(
      'href',
      `/stories/${story.id}/manuscript`,
    );
  });

  it('has no axe violations', async () => {
    const { story, a } = book();
    const { container } = await open(story.id, a.id);
    await screen.findByText('Chapter 1 · Scene 1');
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});

describe('diffProse', () => {
  it('sends only the title or body that changed, with the title trimmed', () => {
    const scene = { title: 'Lane', body: 'Words.' };
    expect(diffProse(scene, 'Lane', 'Words.')).toEqual({});
    expect(diffProse(scene, '  Lane ', 'Words.')).toEqual({});
    expect(diffProse(scene, 'New', 'Words.')).toEqual({ title: 'New' });
    expect(diffProse(scene, 'Lane', 'Words. More.')).toEqual({ body: 'Words. More.' });
    expect(diffProse(scene, '', '')).toEqual({ title: '', body: '' });
  });
});
