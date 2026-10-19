import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editor } from '../../content/site';
import { recallDraft, rememberDraft } from '../../lib/drafts';
import { AUTOSAVE_DELAY_MS } from '../../lib/manuscript';
import { fakeApi, makeChapter, makeScene, makeStory, type FakeApi } from '../../test/fake-api';
import { renderAt } from '../../test/render';

const copy = editor.chapter;
const write = editor.write;

describe('ChapterView', () => {
  let api: FakeApi;

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    api?.restore();
  });

  function book() {
    localStorage.clear();
    const story = makeStory({ title: 'Mist' });
    const one = makeChapter(story.id, { position: 1, title: 'one', summary: 'Wren waits.' });
    const two = makeChapter(story.id, { position: 2 });
    const three = makeChapter(story.id, { position: 3, title: 'Three' });
    const a = makeScene(one, { position: 1, title: 'the lane', body: 'She waited.' });
    const b = makeScene(one, { position: 2, body: 'The mist came up the lane.' });
    const c = makeScene(one, { position: 3, title: 'Dusk', body: 'Night.' });
    const d = makeScene(two, { position: 1, title: 'Dawn', body: 'Morning came.' });
    api = fakeApi({ stories: [story], chapters: [one, two, three], scenes: [a, b, c, d] });
    return { story, one, two, three, a, b, c, d };
  }

  const open = async (storyId: string, chapterId: string) => {
    const rendered = renderAt(`/stories/${storyId}/chapters/${chapterId}`);
    await screen.findAllByRole('textbox');
    return rendered;
  };
  const head = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('header')!;
  const scene = (name: string) => screen.getByRole('region', { name });
  const box = (name: string) => screen.getByRole('textbox', { name });

  it('lays every scene of the chapter on one sheet, in order, with a break between them', async () => {
    const { story, one, a, b, c } = book();
    await open(story.id, one.id);
    const top = head('One');
    expect(within(top).getByText('Chapter 1')).toBeInTheDocument();
    expect(within(top).getByText('Wren waits.')).toBeInTheDocument();
    expect(within(top).getByText('9 words', { exact: false })).toBeInTheDocument();
    expect(within(top).getByText(copy.intro)).toBeInTheDocument();

    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'The Lane',
      'Scene 2',
      'Dusk',
    ]);
    expect(box('The Lane')).toHaveValue('She waited.');
    expect(box('Scene 2')).toHaveValue('The mist came up the lane.');
    expect(box('Dusk')).toHaveValue('Night.');
    expect(screen.getAllByRole('separator', { name: copy.sceneBreak })).toHaveLength(2);
    expect(within(scene('Scene 2')).getByText('6 words')).toBeInTheDocument();
    expect(
      within(scene('The Lane')).getByRole('link', { name: `${copy.openScene}: The Lane` }),
    ).toHaveAttribute('href', `/stories/${story.id}/write/${a.id}`);

    // Each scene's prose is fetched once, and only this chapter's.
    const fetched = api.calls.filter((call) => call.method === 'GET' && call.url.startsWith('/api/scenes/'));
    expect(fetched.map((call) => call.url).sort()).toEqual(
      [a, b, c].map((s) => `/api/scenes/${s.id}`).sort(),
    );
  });

  it('saves a scene on its own a moment after typing stops in it, and the counts follow', async () => {
    const { story, one, b } = book();
    await open(story.id, one.id);
    fireEvent.change(box('Scene 2'), { target: { value: 'The mist came up the lane, slowly, grey.' } });
    expect(within(scene('Scene 2')).getByText('8 words')).toBeInTheDocument();
    expect(within(scene('Scene 2')).getByRole('status')).toHaveTextContent(write.unsaved);
    expect(within(scene('Dusk')).getByRole('status')).toHaveTextContent('');
    expect(api.calls.filter((call) => call.method === 'PATCH')).toHaveLength(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS + 50);
    });
    await waitFor(() => expect(within(scene('Scene 2')).getByRole('status')).toHaveTextContent(write.saved));
    expect(api.calls.filter((call) => call.method === 'PATCH')).toEqual([
      {
        method: 'PATCH',
        url: `/api/scenes/${b.id}`,
        body: { body: 'The mist came up the lane, slowly, grey.' },
      },
    ]);
    // The chapter's count comes from the tree, which follows without fetching it again.
    expect(within(head('One')).getByText('11 words', { exact: false })).toBeInTheDocument();
    expect(api.calls.filter((call) => call.url.endsWith('/manuscript'))).toHaveLength(1);
    // A save does not fetch the scene again, so nothing typed since is overwritten.
    expect(
      api.calls.filter((call) => call.url === `/api/scenes/${b.id}` && call.method === 'GET'),
    ).toHaveLength(1);
  });

  it('saves at once on Ctrl+S, the scene typed in and no other', async () => {
    const { story, one, c } = book();
    await open(story.id, one.id);
    fireEvent.change(box('Dusk'), { target: { value: 'Night fell.' } });
    fireEvent.keyDown(box('Dusk'), { key: 's', ctrlKey: true });
    await waitFor(() =>
      expect(api.calls.at(-1)).toEqual({
        method: 'PATCH',
        url: `/api/scenes/${c.id}`,
        body: { body: 'Night fell.' },
      }),
    );
    expect(api.calls.filter((call) => call.method === 'PATCH')).toHaveLength(1);
    fireEvent.keyDown(box('Dusk'), { key: 'x', ctrlKey: true });
    fireEvent.keyDown(box('Dusk'), { key: 's' });
    expect(api.calls.filter((call) => call.method === 'PATCH')).toHaveLength(1);
  });

  it('shows a refused save under its own scene, and keeps the words', async () => {
    const { story, one } = book();
    await open(story.id, one.id);
    api.fail({ status: 400, body: { error: 'Refused.', issues: [{ path: 'body', message: 'Too long.' }] } });
    fireEvent.change(box('The Lane'), { target: { value: 'Kept.' } });
    fireEvent.keyDown(box('The Lane'), { key: 's', metaKey: true });
    expect(await within(scene('The Lane')).findByRole('alert')).toHaveTextContent('Too long.');
    expect(box('The Lane')).toHaveValue('Kept.');
    expect(within(scene('Dusk')).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('sends words still waiting when the chapter is left, and opens the next one fresh', async () => {
    const { story, one, two, a } = book();
    const { router } = await open(story.id, one.id);
    expect(screen.queryByRole('link', { name: copy.previous })).not.toBeInTheDocument();
    fireEvent.change(box('The Lane'), { target: { value: 'Leaving now.' } });
    fireEvent.click(screen.getByRole('link', { name: copy.next }));
    await waitFor(() => expect(api.scenes.find((s) => s.id === a.id)?.body).toBe('Leaving now.'));
    expect(router.state.location.pathname).toBe(`/stories/${story.id}/chapters/${two.id}`);
    expect(await screen.findByRole('textbox', { name: 'Dawn' })).toHaveValue('Morning came.');
    expect(screen.queryByRole('textbox', { name: 'The Lane' })).not.toBeInTheDocument();
    expect(within(head('Chapter 2')).getByText('Chapter 2', { selector: '.eyebrow' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: copy.previous })).toHaveAttribute(
      'href',
      `/stories/${story.id}/chapters/${one.id}`,
    );
  });

  it('says so when the chapter has no scenes yet, with a way to the manuscript', async () => {
    const { story, three } = book();
    renderAt(`/stories/${story.id}/chapters/${three.id}`);
    const empty = await screen.findByText(copy.noScenes, { exact: false });
    expect(within(empty).getByRole('link', { name: editor.nav.manuscript })).toHaveAttribute(
      'href',
      `/stories/${story.id}/manuscript`,
    );
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: copy.next })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: copy.previous })).toBeInTheDocument();
  });

  it('says plainly when there is no chapter at the address', async () => {
    const { story } = book();
    renderAt(`/stories/${story.id}/chapters/00000000-0000-4000-8000-999999999999`);
    expect(await screen.findByRole('heading', { level: 2, name: copy.notFound })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: copy.back })[0]).toHaveAttribute(
      'href',
      `/stories/${story.id}/manuscript`,
    );
    expect(api.calls.filter((call) => call.url.startsWith('/api/scenes/'))).toHaveLength(0);
  });

  it('says why the prose could not be fetched, and tries again when asked', async () => {
    const { story, one, b } = book();
    api.failAt(`/api/scenes/${b.id}`, 'unreachable');
    renderAt(`/stories/${story.id}/chapters/${one.id}`);
    const alert = await screen.findByRole('alert');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    api.failAt(`/api/scenes/${b.id}`, 'ok');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('textbox', { name: 'Scene 2' })).toHaveValue('The mist came up the lane.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says why the book could not be opened, and tries again when asked', async () => {
    const { story, one } = book();
    api.failAt(`/api/stories/${story.id}/manuscript`, 'unreachable');
    renderAt(`/stories/${story.id}/chapters/${one.id}`);
    const alerts = await screen.findAllByRole('alert');
    api.failAt(`/api/stories/${story.id}/manuscript`, 'ok');
    const retry = alerts.map((el) => within(el).queryByRole('button', { name: 'Try again' })).find(Boolean)!;
    fireEvent.click(retry);
    expect(await screen.findByRole('textbox', { name: 'The Lane' })).toBeInTheDocument();
  });

  it('grows each box with its words, and again when the window changes width', async () => {
    const { story, one } = book();
    let tall = 240;
    const height = vi
      .spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get')
      .mockImplementation(() => tall);
    try {
      await open(story.id, one.id);
      expect(box('The Lane').style.height).toBe('240px');
      tall = 480;
      fireEvent.change(box('The Lane'), { target: { value: 'She waited.\n\nAnd waited.' } });
      expect(box('The Lane').style.height).toBe('480px');
      tall = 600;
      act(() => {
        window.dispatchEvent(new Event('resize'));
      });
      expect(box('Dusk').style.height).toBe('600px');
    } finally {
      height.mockRestore();
    }
  });

  it('keeps hostile text as text', async () => {
    const { story, one, a } = book();
    api.scenes.find((s) => s.id === a.id)!.body = '<img src=x onerror=alert(1)><b>bold</b>';
    await open(story.id, one.id);
    expect(box('The Lane')).toHaveValue('<img src=x onerror=alert(1)><b>bold</b>');
    expect(document.querySelector('main img, main b')).toBeNull();
  });

  it('has no axe violations', async () => {
    const { story, one } = book();
    const { container } = await open(story.id, one.id);
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  it('offers kept words back for the one scene that has them, to restore or discard', async () => {
    const { story, one, a, c } = book();
    rememberDraft(a.id, { body: 'She waited. Then the mist came.' });
    rememberDraft(c.id, { body: 'Night fell.' });
    await open(story.id, one.id);
    const notices = screen.getAllByRole('region', { name: editor.write.recover.heading });
    expect(notices).toHaveLength(2);
    const lane = scene('The Lane');
    fireEvent.click(within(lane).getByRole('button', { name: editor.write.recover.restore }));
    expect(box('The Lane')).toHaveValue('She waited. Then the mist came.');
    expect(
      within(lane).queryByRole('region', { name: editor.write.recover.heading }),
    ).not.toBeInTheDocument();
    const dusk = scene('Dusk');
    fireEvent.click(within(dusk).getByRole('button', { name: editor.write.recover.discard }));
    expect(box('Dusk')).toHaveValue('Night.');
    expect(recallDraft(c.id)).toBeNull();
    expect(screen.queryAllByRole('region', { name: editor.write.recover.heading })).toHaveLength(0);
  });
});
