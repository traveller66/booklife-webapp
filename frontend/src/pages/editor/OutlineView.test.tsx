import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { editor } from '../../content/site';
import { fakeApi, makeChapter, makeCharacter, makeScene, makeStory, type FakeApi } from '../../test/fake-api';
import { renderAt } from '../../test/render';

const copy = editor.outline;

describe('OutlineView', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  function book() {
    const story = makeStory({ title: 'Mist' });
    const wren = makeCharacter(story.id, { name: 'Wren' });
    const one = makeChapter(story.id, { position: 1, title: 'One', summary: 'Wren waits.' });
    const two = makeChapter(story.id, { position: 2 });
    const a = makeScene(one, {
      position: 1,
      title: 'The lane',
      summary: 'The mist comes up.',
      goal: 'Set the mood.',
      location: 'The lane',
      povCharacterId: wren.id,
      tension: 4,
      body: 'one two three',
    });
    const b = makeScene(one, { position: 2 });
    api = fakeApi({ stories: [story], characters: [wren], chapters: [one, two], scenes: [a, b] });
    return { story, wren, one, two, a, b };
  }

  const open = async (storyId: string) => {
    const rendered = renderAt(`/stories/${storyId}/outline`);
    await screen.findByRole('heading', { level: 2, name: copy.heading });
    return rendered;
  };

  it('shows every scene as a card under its chapter, with its facts or what is not yet said', async () => {
    const { story, a } = book();
    await open(story.id);
    expect(await screen.findByRole('heading', { level: 3, name: /One/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: /Chapter 2/ })).toBeInTheDocument();
    expect(screen.getByText('Wren waits.')).toBeInTheDocument();
    const cards = screen.getAllByRole('heading', { level: 4 });
    expect(cards.map((h) => h.textContent)).toEqual(['The lane', 'Scene 2']);
    const first = cards[0]!.closest('li')!;
    expect(within(first).getByText('The mist comes up.')).toBeInTheDocument();
    expect(within(first).getByText('Set the mood.')).toBeInTheDocument();
    expect(within(first).getByText('The lane', { selector: 'dd' })).toBeInTheDocument();
    await within(first).findByText('Wren');
    expect(within(first).getByText('4 · Tense')).toBeInTheDocument();
    expect(within(first).getByText('3 words')).toBeInTheDocument();
    expect(within(first).getByRole('link', { name: copy.write })).toHaveAttribute(
      'href',
      `/stories/${story.id}/write/${a.id}`,
    );
    const second = cards[1]!.closest('li')!;
    expect(within(second).getAllByText(copy.unsaid)).toHaveLength(3);
    expect(within(second).getByText(copy.nowhere)).toBeInTheDocument();
    expect(within(second).getByText(copy.noPov)).toBeInTheDocument();
    expect(
      within(screen.getByRole('heading', { level: 3, name: /Chapter 2/ }).closest('section')!).getByText(
        copy.noScenes,
      ),
    ).toBeInTheDocument();
  });

  it('says when there is nothing to outline yet, with a way to the manuscript', async () => {
    const story = makeStory();
    api = fakeApi([story]);
    await open(story.id);
    const empty = await screen.findByText(copy.empty, { exact: false });
    expect(within(empty.closest('p')!).getByRole('link', { name: editor.nav.manuscript })).toHaveAttribute(
      'href',
      `/stories/${story.id}/manuscript`,
    );
  });

  it('opens one card for editing, saves it, closes it and shows the new facts', async () => {
    const { story, b } = book();
    await open(story.id);
    await screen.findByRole('heading', { level: 4, name: 'Scene 2' });
    fireEvent.click(screen.getByRole('button', { name: `${copy.edit}: Scene 2` }));
    const card = screen.getByRole('heading', { level: 4, name: 'Scene 2' }).closest('li')!;
    fireEvent.change(within(card).getByLabelText(editor.scene.summaryLabel), {
      target: { value: 'Ash arrives.' },
    });
    fireEvent.change(within(card).getByLabelText(editor.scene.tensionLabel), { target: { value: '1' } });
    fireEvent.click(within(card).getByRole('button', { name: editor.scene.save }));
    await waitFor(() => expect(within(card).getByText('Ash arrives.')).toBeInTheDocument());
    expect(within(card).getByText('1 · Calm')).toBeInTheDocument();
    expect(within(card).queryByLabelText(editor.scene.summaryLabel)).not.toBeInTheDocument();
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/scenes/${b.id}`,
      body: { summary: 'Ash arrives.', tension: 1 },
    });
  });

  it('closes a card again without saving', async () => {
    const { story } = book();
    await open(story.id);
    await screen.findByRole('heading', { level: 4, name: 'Scene 2' });
    fireEvent.click(screen.getByRole('button', { name: `${copy.edit}: Scene 2` }));
    expect(screen.getByLabelText(editor.scene.summaryLabel)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: `${copy.close}: Scene 2` }));
    expect(screen.queryByLabelText(editor.scene.summaryLabel)).not.toBeInTheDocument();
    expect(api.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
  });

  it('keeps hostile text as text', async () => {
    const story = makeStory();
    const chapter = makeChapter(story.id);
    api = fakeApi({
      stories: [story],
      chapters: [chapter],
      scenes: [makeScene(chapter, { summary: '<img src=x onerror=alert(1)>', location: '<b>b</b>' })],
    });
    await open(story.id);
    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(screen.getByText('<b>b</b>')).toBeInTheDocument();
    expect(document.querySelector('main img, main b')).toBeNull();
  });

  it('has no axe violations with cards open and closed', async () => {
    const { story } = book();
    const { container } = await open(story.id);
    await screen.findByRole('heading', { level: 4, name: 'Scene 2' });
    fireEvent.click(screen.getByRole('button', { name: `${copy.edit}: Scene 2` }));
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
