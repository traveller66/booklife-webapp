import { fireEvent, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import { strFromU8, unzipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exports as copy, stories } from '../content/site';
import { fakeApi, makeChapter, makeCharacter, makeScene, makeStory, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

const saved = vi.hoisted(() => [] as Array<{ name: string; type: string; content: string | Uint8Array }>);
vi.mock('../lib/save-file', () => ({
  saveFile: (name: string, type: string, content: string | Uint8Array) =>
    void saved.push({ name, type, content }),
}));

const today = () => new Date().toISOString().slice(0, 10);
const zipped = (content: string | Uint8Array) => {
  const files = unzipSync(content as Uint8Array);
  return Object.fromEntries(Object.entries(files).map(([path, bytes]) => [path, strFromU8(bytes)]));
};

describe('ExportPage', () => {
  let api: FakeApi;
  const mist = makeStory({ title: 'the lane in the mist' });
  const old = makeStory({ title: 'An Old Idea', archivedAt: '2026-10-01T10:00:00.000Z' });
  const chapter = makeChapter(mist.id, { position: 1, title: 'The Turning' });
  const scene = makeScene(chapter, { position: 1, title: 'Hostile prose', body: 'The mist came down.' });
  const mara = makeCharacter(mist.id, { name: 'Mara Vale', tagline: 'Never looks back.' });
  const sketch = makeCharacter(null, { name: 'A Stranger' });

  beforeEach(() => {
    saved.length = 0;
    api = fakeApi({ stories: [mist, old], chapters: [chapter], scenes: [scene], characters: [mara, sketch] });
  });

  afterEach(() => {
    api.restore();
  });

  it('reads the shelf, what is put away and everyone, then offers the five exports with the whole workshop chosen', async () => {
    renderAt('/export');
    expect(screen.getByRole('heading', { level: 1, name: copy.heading })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(copy.loading);
    expect(await screen.findByRole('radio', { name: copy.what.everything })).toBeChecked();
    // Besides the one question every page asks: who is signed in.
    expect(
      api.calls
        .map((c) => c.url)
        .filter((url) => !url.startsWith('/api/auth/'))
        .sort(),
    ).toEqual(['/api/characters', '/api/stories', '/api/stories?archived=true']);
    for (const name of [copy.what.story, copy.what.stories, copy.what.character, copy.what.characters])
      expect(screen.getByRole('radio', { name })).toBeEnabled();
    expect(screen.getByRole('radio', { name: copy.format.text })).toBeChecked();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByText(copy.pictures)).toBeInTheDocument();
    expect((await axe.run(document.body)).violations).toEqual([]);
  });

  it('arrives from a story with that story chosen, and makes its folder as a zip', async () => {
    renderAt(`/export?story=${mist.id}`);
    expect(await screen.findByRole('radio', { name: copy.what.story })).toBeChecked();
    const which = screen.getByRole('combobox', { name: copy.what.storyLabel });
    expect(which).toHaveValue(mist.id);
    expect(Array.from((which as HTMLSelectElement).options).map((o) => o.textContent)).toEqual([
      'The Lane in the Mist',
      `An Old Idea (${copy.what.putAway})`,
    ]);
    fireEvent.click(screen.getByRole('button', { name: copy.make }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(api.calls.at(-1)).toEqual({ method: 'GET', url: `/api/export?target=story&id=${mist.id}` });
    expect(saved[0]!.name).toBe('The Lane in the Mist.zip');
    expect(saved[0]!.type).toBe('application/zip');
    const files = zipped(saved[0]!.content);
    expect(Object.keys(files)).toEqual([
      'The Lane in the Mist/About This Export.txt',
      'The Lane in the Mist/Story.txt',
      'The Lane in the Mist/The Lane in the Mist.txt',
      'The Lane in the Mist/Manuscript/01 The Turning/01 Hostile Prose.txt',
      'The Lane in the Mist/Characters/Mara Vale.txt',
      'The Lane in the Mist/booklife.json',
    ]);
    expect(files['The Lane in the Mist/Manuscript/01 The Turning/01 Hostile Prose.txt']).toContain(
      '\n\n* * *\n\nThe mist came down.\n',
    );
    expect(files['The Lane in the Mist/About This Export.txt']).not.toContain('For:'); // the local writer has no name yet
    expect(screen.getByRole('status')).toHaveTextContent(`“The Lane in the Mist.zip” ${copy.made}`);
  });

  it('arrives from a profile with that character chosen, and makes one file', async () => {
    renderAt(`/export?character=${mara.id}`);
    expect(await screen.findByRole('radio', { name: copy.what.character })).toBeChecked();
    const who = screen.getByRole('combobox', { name: copy.what.characterLabel });
    expect(who).toHaveValue(mara.id);
    expect(Array.from((who as HTMLSelectElement).options).map((o) => o.textContent)).toEqual([
      `A Stranger (${copy.what.sketch})`,
      'Mara Vale (The Lane in the Mist)',
    ]);
    fireEvent.click(screen.getByRole('radio', { name: copy.format.markdown }));
    fireEvent.click(screen.getByRole('button', { name: copy.make }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(api.calls.at(-1)).toEqual({ method: 'GET', url: `/api/export?target=character&id=${mara.id}` });
    expect(saved[0]).toEqual({
      name: 'Mara Vale.md',
      type: 'text/markdown;charset=utf-8',
      content: expect.stringContaining(
        '# Mara Vale\n\n**Role:** Supporting\\\n**Story:** The Lane in the Mist\\\n**In a line:** Never looks back.',
      ),
    });
  });

  it('exports everyone, or every story, or the whole workshop, each named for the day', async () => {
    renderAt('/export');
    await screen.findByRole('radio', { name: copy.what.everything });
    fireEvent.click(screen.getByRole('radio', { name: copy.what.characters }));
    fireEvent.click(screen.getByRole('button', { name: copy.make }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toBe(`BookLife Characters ${today()}.zip`);
    expect(Object.keys(zipped(saved[0]!.content))).toEqual([
      `BookLife Characters ${today()}/About This Export.txt`,
      `BookLife Characters ${today()}/Sketches/A Stranger.txt`,
      `BookLife Characters ${today()}/The Lane in the Mist/Mara Vale.txt`,
      `BookLife Characters ${today()}/booklife.json`,
    ]);

    fireEvent.click(screen.getByRole('radio', { name: copy.what.stories }));
    fireEvent.click(screen.getByRole('button', { name: copy.make }));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved[1]!.name).toBe(`BookLife Stories ${today()}.zip`);
    expect(Object.keys(zipped(saved[1]!.content))).toContain(
      `BookLife Stories ${today()}/Put Away/An Old Idea/Story.txt`,
    );

    fireEvent.click(screen.getByRole('radio', { name: copy.what.everything }));
    fireEvent.click(screen.getByRole('button', { name: copy.make }));
    await waitFor(() => expect(saved).toHaveLength(3));
    expect(saved[2]!.name).toBe(`BookLife Export ${today()}.zip`);
    const files = zipped(saved[2]!.content);
    expect(Object.keys(files)).toContain(`BookLife Export ${today()}/Goals.txt`);
    expect(Object.keys(files)).toContain(`BookLife Export ${today()}/Characters/Sketches/A Stranger.txt`);
    expect(api.calls.slice(-3).map((c) => c.url)).toEqual([
      '/api/export?target=characters',
      '/api/export?target=stories',
      '/api/export?target=everything',
    ]);
  });

  it('offers only the whole workshop when there is nothing else, and falls back to it from a link', async () => {
    api.restore();
    api = fakeApi([]);
    renderAt(`/export?story=${mist.id}`);
    expect(await screen.findByRole('radio', { name: copy.what.everything })).toBeChecked();
    for (const name of [copy.what.story, copy.what.stories, copy.what.character, copy.what.characters])
      expect(screen.getByRole('radio', { name })).toBeDisabled();
    expect(screen.getByText(copy.what.noStories)).toBeInTheDocument();
    expect(screen.getByText(copy.what.noCharacters)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: copy.make }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toBe(`BookLife Export ${today()}.zip`);
  });

  it('holds the button while the file is made, says why when the server refuses, and makes no file', async () => {
    renderAt('/export');
    await screen.findByRole('radio', { name: copy.what.everything });
    api.failAt('/api/export', { status: 404, body: { error: 'No such story.' } });
    fireEvent.click(screen.getByRole('button', { name: copy.make }));
    expect(screen.getByRole('button', { name: copy.making })).toBeDisabled();
    expect(await screen.findByRole('alert')).toHaveTextContent('No such story.');
    expect(screen.getByRole('button', { name: copy.make })).toBeEnabled();
    expect(saved).toEqual([]);
  });

  it('says the workshop is out of reach when nothing answers', async () => {
    api.fail('unreachable');
    renderAt('/export');
    expect(
      await screen.findByRole('heading', { level: 2, name: stories.unreachable.heading }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: copy.make })).not.toBeInTheDocument();
  });

  it('shows the server’s own words when the lists cannot be read', async () => {
    api.fail({ status: 500, body: { error: 'Could not read the shelf.' } });
    renderAt('/export');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the shelf.');
  });
});
