import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { editor } from '../content/site';
import { stripBody, type ManuscriptChapter } from '../lib/manuscript';
import type { ManuscriptState } from '../pages/editor/context';
import { fakeApi, makeChapter, makeScene, makeStory, type FakeApi } from '../test/fake-api';
import { Binder } from './Binder';

const copy = editor.binder;
const story = makeStory({ title: 'Mist' });
const one = makeChapter(story.id, { position: 1, title: 'the turning' });
const two = makeChapter(story.id, { position: 2 });
const lane = makeScene(one, { position: 1, title: 'the lane' });
const after = makeScene(one, { position: 2 });
const chapters: ManuscriptChapter[] = [
  { ...one, scenes: [stripBody(lane), stripBody(after)], wordCount: 0 },
  { ...two, scenes: [], wordCount: 0 },
];

function renderBinder(path: string, manuscript: ManuscriptState = { state: 'ready', chapters }) {
  const reload = vi.fn(async () => {});
  const element = <Binder storyId={story.id} manuscript={manuscript} reload={reload} />;
  const router = createMemoryRouter(
    [
      { path: '/stories/:id/manuscript', element },
      { path: '/stories/:id/write/:sceneId', element },
      { path: '/stories/:id/chapters/:chapterId', element },
    ],
    { initialEntries: [path] },
  );
  return { ...render(<RouterProvider router={router} />), router, reload };
}

const book = () => within(screen.getByRole('navigation', { name: copy.heading }));

describe('Binder', () => {
  let api: FakeApi | undefined;

  afterEach(() => {
    api?.restore();
    api = undefined;
  });

  it('lists every chapter, open, with its scenes as links to the writing page', () => {
    renderBinder(`/stories/${story.id}/manuscript`);
    expect(screen.getByRole('heading', { level: 2, name: copy.heading })).toBeInTheDocument();
    const toggles = book().getAllByRole('button', { expanded: true });
    expect(toggles.map((b) => b.textContent)).toEqual(['The Turning', 'Chapter 2']);
    expect(book().getByRole('link', { name: 'The Lane' })).toHaveAttribute(
      'href',
      `/stories/${story.id}/write/${lane.id}`,
    );
    expect(book().getByRole('link', { name: 'Scene 2' })).toHaveAttribute(
      'href',
      `/stories/${story.id}/write/${after.id}`,
    );
    expect(book().getByText(copy.noScenes)).toBeInTheDocument();
    expect(book().queryByRole('link', { current: 'page' })).not.toBeInTheDocument();
  });

  it('marks the scene being written, and keeps it in view in a long book', () => {
    // jsdom has no scrollIntoView; a browser's is what the binder calls.
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
      scrolled.push(this);
    });
    try {
      renderBinder(`/stories/${story.id}/write/${after.id}`);
      const here = book().getByRole('link', { name: 'Scene 2' });
      expect(here).toHaveAttribute('aria-current', 'page');
      expect(book().getByRole('link', { name: 'The Lane' })).not.toHaveAttribute('aria-current');
      expect(scrolled).toContain(here);
      expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it('gives every chapter a way to read it as one, and marks the chapter being read', () => {
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
      scrolled.push(this);
    });
    try {
      renderBinder(`/stories/${story.id}/chapters/${two.id}`);
      const turning = book().getByRole('link', { name: `${copy.read} The Turning ${copy.asOne}` });
      expect(turning).toHaveAttribute('href', `/stories/${story.id}/chapters/${one.id}`);
      expect(turning).not.toHaveAttribute('aria-current');
      const reading = book().getByRole('link', { name: `${copy.read} Chapter 2 ${copy.asOne}` });
      expect(reading).toHaveAttribute('aria-current', 'page');
      expect(reading.className).toMatch(/rowToolHere/);
      expect(scrolled).toContain(reading);
      expect(book().getByRole('link', { name: 'The Lane' })).not.toHaveAttribute('aria-current');
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it('closes a chapter and opens it again', () => {
    renderBinder(`/stories/${story.id}/manuscript`);
    const toggle = book().getByRole('button', { name: 'The Turning' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(book().queryByRole('link', { name: 'The Lane' })).not.toBeInTheDocument();
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)).not.toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(book().getByRole('link', { name: 'The Lane' })).toBeVisible();
  });

  it('adds a scene to a chapter, even a closed one, and opens it to be written', async () => {
    api = fakeApi({ stories: [story], chapters: [one, two], scenes: [lane, after] });
    const { router, reload } = renderBinder(`/stories/${story.id}/manuscript`);
    fireEvent.click(book().getByRole('button', { name: 'Chapter 2' }));
    fireEvent.click(book().getByRole('button', { name: `${copy.addScene} Chapter 2` }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/\/write\//));
    const added = api.scenes.find((s) => s.chapterId === two.id)!;
    expect(api.calls).toContainEqual({ method: 'POST', url: `/api/chapters/${two.id}/scenes`, body: {} });
    expect(router.state.location.pathname).toBe(`/stories/${story.id}/write/${added.id}`);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(book().getByRole('button', { name: 'Chapter 2' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('adds a chapter at the end of the book', async () => {
    api = fakeApi({ stories: [story], chapters: [one, two], scenes: [lane, after] });
    const { reload } = renderBinder(`/stories/${story.id}/manuscript`);
    fireEvent.click(book().getByRole('button', { name: copy.addChapter }));
    expect(book().getByRole('button', { name: copy.adding })).toBeDisabled();
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(api.calls).toContainEqual({ method: 'POST', url: `/api/stories/${story.id}/chapters`, body: {} });
    expect(book().getByRole('button', { name: copy.addChapter })).toBeEnabled();
  });

  it('says why when a scene cannot be added, and stays where it is', async () => {
    api = fakeApi({ stories: [story], chapters: [one, two], scenes: [lane, after] });
    api.failAt(`/api/chapters/${one.id}/scenes`, { status: 404, body: { error: 'No such chapter.' } });
    const { router, reload } = renderBinder(`/stories/${story.id}/manuscript`);
    fireEvent.click(book().getByRole('button', { name: `${copy.addScene} The Turning` }));
    expect(await book().findByRole('alert')).toHaveTextContent('No such chapter.');
    expect(router.state.location.pathname).toBe(`/stories/${story.id}/manuscript`);
    expect(reload).not.toHaveBeenCalled();
  });

  it('says when the book is opening, when it could not be read, and when it has no chapters', () => {
    const { unmount } = renderBinder(`/stories/${story.id}/manuscript`, { state: 'loading' });
    expect(book().getByRole('status')).toHaveTextContent(copy.loading);
    unmount();
    const failed = renderBinder(`/stories/${story.id}/manuscript`, {
      state: 'failed',
      message: 'The workshop is out of reach.',
      retry: true,
    });
    expect(book().getByText('The workshop is out of reach.')).toBeInTheDocument();
    expect(book().queryByRole('button', { name: copy.addChapter })).not.toBeInTheDocument();
    failed.unmount();
    renderBinder(`/stories/${story.id}/manuscript`, { state: 'ready', chapters: [] });
    expect(book().getByText(copy.empty)).toBeInTheDocument();
    expect(book().getByRole('button', { name: copy.addChapter })).toBeInTheDocument();
  });

  it('opens as a drawer from its button, and closes when a scene is opened, by Close, or by a tap outside', async () => {
    const { router } = renderBinder(`/stories/${story.id}/manuscript`);
    const drawer = () => screen.getByRole('dialog', { hidden: true });
    expect(drawer()).not.toHaveAttribute('open');
    const opener = screen.getByRole('button', { name: copy.open });
    expect(opener).toHaveAttribute('aria-haspopup', 'dialog');

    fireEvent.click(opener);
    expect(drawer()).toHaveAttribute('open');
    const inDrawer = within(drawer());
    fireEvent.click(inDrawer.getByRole('link', { name: 'The Lane' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/stories/${story.id}/write/${lane.id}`));
    expect(drawer()).not.toHaveAttribute('open');
    expect(within(drawer()).queryByRole('link')).not.toBeInTheDocument();

    fireEvent.click(opener);
    fireEvent.click(within(drawer()).getByRole('button', { name: copy.close }));
    expect(drawer()).not.toHaveAttribute('open');

    fireEvent.click(opener);
    fireEvent.click(within(drawer()).getByRole('heading', { name: copy.heading }));
    expect(drawer()).toHaveAttribute('open'); // a tap inside stays open
    fireEvent.click(drawer());
    expect(drawer()).not.toHaveAttribute('open');

    fireEvent.click(opener);
    fireEvent(drawer(), new Event('close')); // Escape, as the browser reports it
    expect(within(drawer()).queryByRole('link')).not.toBeInTheDocument();
  });

  it('keeps hostile titles as text', () => {
    const hostile = makeChapter(story.id, { position: 1, title: '<img src=x onerror=alert(1)>' });
    const scene = makeScene(hostile, { title: '<b>bold</b>' });
    renderBinder(`/stories/${story.id}/manuscript`, {
      state: 'ready',
      chapters: [{ ...hostile, scenes: [stripBody(scene)], wordCount: 0 }],
    });
    expect(book().getByRole('button', { name: '<Img Src=x Onerror=alert(1)>' })).toBeInTheDocument();
    expect(book().getByRole('link', { name: /<b>bold<\/b>/i })).toBeInTheDocument();
    expect(document.querySelector('nav img, nav b')).toBeNull();
  });

  it('has no axe violations, with a chapter closed and a scene current', async () => {
    const { container } = renderBinder(`/stories/${story.id}/write/${lane.id}`);
    fireEvent.click(book().getByRole('button', { name: 'Chapter 2' }));
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  it('has no axe violations with the book open as a drawer', async () => {
    const { container } = renderBinder(`/stories/${story.id}/manuscript`);
    fireEvent.click(screen.getByRole('button', { name: copy.open }));
    expect(screen.getByRole('dialog', { name: copy.heading })).toHaveAttribute('open');
    // jsdom has no layout, so the rail and the drawer are both in view here, two landmarks named
    // alike; the stylesheet shows one or the other, and the browser journeys check that for real.
    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false }, 'landmark-unique': { enabled: false } },
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
