import { render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { ManuscriptChapter } from '../lib/manuscript';
import { makeChapter, makeScene, makeStory } from '../test/fake-api';
import { EditorNav } from './EditorNav';

const story = makeStory({ title: 'Mist' });
const one = makeChapter(story.id, { title: 'One' });
const two = makeChapter(story.id);
const chapters: ManuscriptChapter[] = [
  {
    ...one,
    scenes: [makeScene(one, { body: 'one two three' }), makeScene(one, { body: 'four' })],
    wordCount: 4,
  },
  { ...two, scenes: [makeScene(two, { body: 'five six' })], wordCount: 2 },
];

function renderNav(path: string, props: Partial<Parameters<typeof EditorNav>[0]> = {}) {
  const element = (
    <EditorNav
      storyId={story.id}
      chapters={chapters}
      chapterCount={9}
      wordCount={9999}
      targetWords={null}
      {...props}
    />
  );
  const router = createMemoryRouter(
    [
      { path: '/stories/:id', element },
      { path: '/stories/:id/manuscript', element },
      { path: '/stories/:id/corkboard', element },
      { path: '/stories/:id/write/:sceneId', element },
      { path: '/stories/:id/chapters/:chapterId', element },
      { path: '/stories/:id/beats', element },
    ],
    { initialEntries: [path] },
  );
  return render(<RouterProvider router={router} />);
}

describe('EditorNav', () => {
  it('links to the four parts of the book and marks the current one', () => {
    renderNav(`/stories/${story.id}/corkboard`);
    const nav = screen.getByRole('navigation', { name: 'Parts of the book' });
    const links = nav.querySelectorAll('a');
    expect([...links].map((a) => a.textContent)).toEqual([
      'Overview',
      'Manuscript',
      'Corkboard',
      'Beat Sheet',
    ]);
    expect(links[3]).toHaveAttribute('href', `/stories/${story.id}/beats`);
    expect(links[0]).toHaveAttribute('href', `/stories/${story.id}`);
    expect(links[1]).toHaveAttribute('href', `/stories/${story.id}/manuscript`);
    expect(links[2]).toHaveAttribute('href', `/stories/${story.id}/corkboard`);
    expect(screen.getByRole('link', { name: 'Corkboard' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current');
  });

  it('marks the overview only at the story’s own address, and the manuscript while writing', () => {
    renderNav(`/stories/${story.id}`);
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Manuscript' })).not.toHaveAttribute('aria-current');
  });

  it('marks the manuscript as the current part while a scene is being written, the page being the scene’s', () => {
    renderNav(`/stories/${story.id}/write/${chapters[0]!.scenes[0]!.id}`);
    expect(screen.getByRole('link', { name: 'Manuscript' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current');
  });

  it('marks the manuscript as the current part while a chapter is read as one', () => {
    renderNav(`/stories/${story.id}/chapters/${chapters[0]!.id}`);
    expect(screen.getByRole('link', { name: 'Manuscript' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: 'Corkboard' })).not.toHaveAttribute('aria-current');
  });

  it('counts chapters, scenes, words and pages from the tree when it has loaded', () => {
    renderNav(`/stories/${story.id}`);
    expect(screen.getByText('2 chapters')).toBeInTheDocument();
    expect(screen.getByText('3 scenes')).toBeInTheDocument();
    expect(screen.getByText('6 words', { exact: false })).toHaveTextContent('6 words · 1 page');
    expect(screen.getByText('No target length set.')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('falls back to the story’s own counts until the tree has loaded', () => {
    renderNav(`/stories/${story.id}`, { chapters: null });
    expect(screen.getByText('9 chapters')).toBeInTheDocument();
    expect(screen.queryByText(/scenes?$/)).not.toBeInTheDocument();
    expect(screen.getByText('9,999 words', { exact: false })).toHaveTextContent('about 40 pages');
  });

  it('shows progress towards a target when there is one', () => {
    renderNav(`/stories/${story.id}`, { targetWords: 24 });
    const bar = screen.getByRole('progressbar', { name: 'Progress to target' });
    expect(bar).toHaveAttribute('value', '25');
    expect(screen.getByText('25% of 24 target')).toBeInTheDocument();
    expect(screen.queryByText('No target length set.')).not.toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const { container } = renderNav(`/stories/${story.id}`, { targetWords: 80000 });
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations).toEqual([]);
  });
});
