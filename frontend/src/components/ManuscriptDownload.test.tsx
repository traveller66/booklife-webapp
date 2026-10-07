import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editor } from '../content/site';
import { fakeApi, makeChapter, makeScene, makeStory, type FakeApi } from '../test/fake-api';
import { ManuscriptDownload } from './ManuscriptDownload';

const saved = vi.hoisted(() => [] as Array<{ name: string; type: string; text: string }>);
vi.mock('../lib/save-file', () => ({
  saveFile: (name: string, type: string, text: string) => void saved.push({ name, type, text }),
}));

const copy = editor.manuscript.download;
const story = makeStory({ title: 'the lane in the mist' });
const one = makeChapter(story.id, { position: 1, title: 'the turning' });
const first = makeScene(one, { position: 1, title: 'Not in the book', body: 'The mist came down.' });
const second = makeScene(one, { position: 2, body: 'She waited.' });

describe('ManuscriptDownload', () => {
  let api: FakeApi;

  beforeEach(() => {
    saved.length = 0;
    api = fakeApi({ stories: [story], chapters: [one], scenes: [first, second] });
  });

  afterEach(() => {
    api.restore();
  });

  it('offers the book as plain text or Markdown, and says nothing until asked', () => {
    render(<ManuscriptDownload story={story} />);
    expect(screen.getByRole('heading', { level: 3, name: copy.heading })).toBeInTheDocument();
    expect(screen.getByText(copy.intro)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.text })).toBeEnabled();
    expect(screen.getByRole('button', { name: copy.markdown })).toBeEnabled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(api.calls).toEqual([]);
  });

  it('reads the prose as saved now and hands the browser a .txt named after the story', async () => {
    render(<ManuscriptDownload story={story} />);
    fireEvent.click(screen.getByRole('button', { name: copy.text }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(api.calls).toEqual([{ method: 'GET', url: `/api/stories/${story.id}/manuscript/prose` }]);
    expect(saved[0]).toEqual({
      name: 'The Lane in the Mist.txt',
      type: 'text/plain;charset=utf-8',
      text: '﻿The Lane in the Mist\n\n\nThe Turning\n\nThe mist came down.\n\n* * *\n\nShe waited.\n',
    });
    expect(screen.getByRole('status')).toHaveTextContent(`“The Lane in the Mist.txt” ${copy.made}`);
  });

  it('makes a .md the same way', async () => {
    render(<ManuscriptDownload story={story} />);
    fireEvent.click(screen.getByRole('button', { name: copy.markdown }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toBe('The Lane in the Mist.md');
    expect(saved[0]!.type).toBe('text/markdown;charset=utf-8');
    expect(saved[0]!.text).toMatch(/^# The Lane in the Mist\n\n\n## The Turning\n/);
    expect(screen.getByRole('status')).toHaveTextContent('“The Lane in the Mist.md”');
  });

  it('holds both buttons while one file is being made', async () => {
    render(<ManuscriptDownload story={story} />);
    fireEvent.click(screen.getByRole('button', { name: copy.markdown }));
    expect(screen.getByRole('button', { name: copy.preparing })).toBeDisabled();
    expect(screen.getByRole('button', { name: copy.text })).toBeDisabled();
    await waitFor(() => expect(screen.getByRole('button', { name: copy.markdown })).toBeEnabled());
  });

  it('says why when the prose cannot be read, makes no file, and clears the news of an earlier one', async () => {
    render(<ManuscriptDownload story={story} />);
    fireEvent.click(screen.getByRole('button', { name: copy.text }));
    await screen.findByText(/is ready in your downloads/);
    api.failAt(`/api/stories/${story.id}/manuscript/prose`, {
      status: 404,
      body: { error: 'No such story.' },
    });
    fireEvent.click(screen.getByRole('button', { name: copy.text }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No such story.');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(saved).toHaveLength(1);
  });

  it('keeps a hostile title as text in the name and on the page, never as markup', async () => {
    const hostile = makeStory({ title: '<img src=x onerror=alert(1)>' });
    api.restore();
    api = fakeApi({ stories: [hostile] });
    const { container } = render(<ManuscriptDownload story={hostile} />);
    fireEvent.click(screen.getByRole('button', { name: copy.text }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toBe('Img Src=x Onerror=alert(1).txt');
    expect(container.querySelector('img')).toBeNull();
  });

  it('has no axe violations, before and after a file is made', async () => {
    const { container } = render(<ManuscriptDownload story={story} />);
    const check = async () =>
      (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations.map(
        (v) => `${v.id}: ${v.help}`,
      );
    expect(await check()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: copy.text }));
    await screen.findByText(/is ready in your downloads/);
    expect(await check()).toEqual([]);
  });
});
