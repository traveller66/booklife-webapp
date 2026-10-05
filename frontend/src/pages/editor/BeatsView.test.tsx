import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { beats as sheet, findBeat } from '../../content/beats';
import { editor } from '../../content/site';
import type { StoryBeat } from '../../lib/beats';
import type { Scene } from '../../lib/manuscript';
import { fakeApi, makeChapter, makeScene, makeStory, stamp, type FakeApi } from '../../test/fake-api';
import { renderAt } from '../../test/render';

const copy = editor.beats;

describe('BeatsView', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  /** A 100-word target with two scenes: 10 words, then 40 words. `rowsFor` makes the stored beats from them. */
  function book(rowsFor: (scenes: { a: Scene; b: Scene }) => StoryBeat[] = () => []) {
    const story = makeStory({ title: 'Mist', targetWords: 100 });
    const one = makeChapter(story.id, { position: 1, title: 'One' });
    const a = makeScene(one, { position: 1, title: 'The lane', body: Array(10).fill('w').join(' ') });
    const b = makeScene(one, { position: 2, body: Array(40).fill('w').join(' ') });
    const rows = rowsFor({ a, b }).map((row) => ({ ...row, storyId: story.id }));
    api = fakeApi({ stories: [story], chapters: [one], scenes: [a, b], beats: rows });
    return { story, one, a, b };
  }

  const open = async (storyId: string) => {
    const rendered = renderAt(`/stories/${storyId}/beats`);
    await screen.findByRole('heading', { level: 2, name: copy.heading });
    await screen.findByText(copy.progress, { exact: false });
    return rendered;
  };

  const card = (name: string) => screen.getByRole('heading', { level: 4, name }).closest('li')!;

  it('draws three acts and fifteen beats from the content, each with its usual place and an explanation', async () => {
    const { story } = book();
    await open(story.id);
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Act One · The World as It Is',
      'Act Two · The World Turned Over',
      'Act Three · The World Remade',
    ]);
    const names = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent);
    expect(names).toEqual(sheet.map((b) => b.name));
    const catalyst = card('Catalyst');
    expect(within(catalyst).getByText('Usually at 10–12%')).toBeInTheDocument();
    const tip = within(catalyst).getByRole('tooltip');
    expect(tip).toHaveTextContent(findBeat('catalyst')!.explanation);
    expect(tip).toHaveTextContent('Wonderful Wizard of Oz');
    expect(tip).toHaveTextContent(findBeat('catalyst')!.question);
    const about = within(catalyst).getByRole('button', { name: `${copy.about}: Catalyst` });
    expect(about).toHaveAttribute('aria-describedby', tip.id);
    expect(about).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(about);
    expect(about).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('0 of 15', { exact: false })).toBeInTheDocument();
    expect(api.calls).toContainEqual({ method: 'GET', url: `/api/stories/${story.id}/beats` });
  });

  it('offers every scene in reading order, named by its place in the book', async () => {
    const { story } = book();
    await open(story.id);
    const pick = within(card('Catalyst')).getByLabelText(copy.sceneLabel) as HTMLSelectElement;
    expect([...pick.options].map((o) => o.textContent)).toEqual([
      copy.sceneNone,
      'Chapter 1 · Scene 1 · The Lane',
      'Chapter 1 · Scene 2',
    ]);
  });

  it('saves a note and a scene for a beat, and says where the scene falls', async () => {
    const { story, a } = book();
    await open(story.id);
    const catalyst = card('Catalyst');
    fireEvent.change(within(catalyst).getByLabelText(copy.noteLabel), { target: { value: 'The cyclone.' } });
    fireEvent.change(within(catalyst).getByLabelText(copy.sceneLabel), { target: { value: a.id } });
    fireEvent.click(within(catalyst).getByRole('button', { name: copy.save }));
    await waitFor(() => expect(within(catalyst).getByRole('status')).toHaveTextContent(copy.saved));
    expect(api.calls.at(-1)).toEqual({
      method: 'PUT',
      url: `/api/stories/${story.id}/beats/catalyst`,
      body: { note: 'The cyclone.', sceneId: a.id },
    });
    // Scene 1's middle is at 5 of the 100-word target: early for a 10–12% beat.
    expect(within(catalyst).getByText(/Early by 5 points/)).toHaveTextContent(
      'the scene falls at 5% of the book, before the usual 10%. Measured against your target length.',
    );
    expect(within(catalyst).getByRole('link', { name: 'One · The Lane' })).toHaveAttribute(
      'href',
      `/stories/${story.id}/write/${a.id}`,
    );
    expect(screen.getByText('1 of 15', { exact: false })).toBeInTheDocument();
    expect(within(catalyst).getByRole('button', { name: `${copy.clear}: Catalyst` })).toBeInTheDocument();
  });

  it('says on time, and late, from the stored rows', async () => {
    const { story } = book(({ a, b }) => [
      {
        id: 'r1',
        storyId: '',
        beat: 'opening_image',
        note: '',
        sceneId: a.id,
        createdAt: stamp,
        updatedAt: stamp,
      },
      {
        id: 'r2',
        storyId: '',
        beat: 'catalyst',
        note: 'Late.',
        sceneId: b.id,
        createdAt: stamp,
        updatedAt: stamp,
      },
    ]);
    await open(story.id);
    // Scene 1's middle at 5%: late for the opening image (0–1%)? Yes, by 4 points.
    expect(within(card('Opening Image')).getByText(/Late by 4 points/)).toBeInTheDocument();
    // Scene 2's middle is at 10 + 20 = 30%: late for the catalyst (10–12%).
    expect(within(card('Catalyst')).getByText(/Late by 18 points/)).toHaveTextContent('falls at 30%');
    expect(within(card('Catalyst')).getByLabelText(copy.noteLabel)).toHaveValue('Late.');
    expect(screen.getByText('2 of 15', { exact: false })).toBeInTheDocument();
  });

  it('says on time when the scene is where the beat belongs', async () => {
    const { story } = book(({ b }) => [
      {
        id: 'r1',
        storyId: '',
        beat: 'fun_and_games',
        note: '',
        sceneId: b.id,
        createdAt: stamp,
        updatedAt: stamp,
      },
    ]);
    await open(story.id);
    expect(within(card('Fun and Games')).getByText(/On time/)).toHaveTextContent('falls at 30% of the book');
  });

  it('says when nothing changed, shows the server’s refusal, and clears a beat', async () => {
    const { story } = book(({ a }) => [
      {
        id: 'r1',
        storyId: '',
        beat: 'catalyst',
        note: 'Kept.',
        sceneId: a.id,
        createdAt: stamp,
        updatedAt: stamp,
      },
    ]);
    await open(story.id);
    const catalyst = card('Catalyst');
    fireEvent.click(within(catalyst).getByRole('button', { name: copy.save }));
    await waitFor(() => expect(within(catalyst).getByRole('status')).toHaveTextContent(copy.nothingToSave));

    api.fail({ status: 400, body: { error: 'Refused.', issues: [{ path: 'note', message: 'Too long.' }] } });
    fireEvent.change(within(catalyst).getByLabelText(copy.noteLabel), { target: { value: 'More.' } });
    fireEvent.click(within(catalyst).getByRole('button', { name: copy.save }));
    expect(await within(catalyst).findByRole('alert')).toHaveTextContent('Too long.');
    api.fail('ok');

    fireEvent.click(within(catalyst).getByRole('button', { name: `${copy.clear}: Catalyst` }));
    await waitFor(() => expect(within(catalyst).getByLabelText(copy.noteLabel)).toHaveValue(''));
    expect(api.calls.at(-1)).toEqual({ method: 'DELETE', url: `/api/stories/${story.id}/beats/catalyst` });
    expect(
      within(catalyst).queryByRole('button', { name: `${copy.clear}: Catalyst` }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('0 of 15', { exact: false })).toBeInTheDocument();
  });

  it('points to the manuscript when there are no scenes to tie beats to', async () => {
    const story = makeStory();
    api = fakeApi([story]);
    await open(story.id);
    expect(screen.getByText(copy.noScenes, { exact: false })).toBeInTheDocument();
    expect(within(card('Catalyst')).getByLabelText(copy.sceneLabel)).toBeDisabled();
  });

  it('keeps hostile notes as text', async () => {
    const { story } = book(() => [
      {
        id: 'r1',
        storyId: '',
        beat: 'finale',
        note: '<img src=x onerror=alert(1)>',
        sceneId: null,
        createdAt: stamp,
        updatedAt: stamp,
      },
    ]);
    await open(story.id);
    expect(within(card('Finale')).getByLabelText(copy.noteLabel)).toHaveValue('<img src=x onerror=alert(1)>');
    expect(document.querySelector('main img')).toBeNull();
  });

  it('has no axe violations with a tooltip open and a placement shown', async () => {
    const { story } = book(({ a }) => [
      {
        id: 'r1',
        storyId: '',
        beat: 'catalyst',
        note: 'x',
        sceneId: a.id,
        createdAt: stamp,
        updatedAt: stamp,
      },
    ]);
    const { container } = await open(story.id);
    fireEvent.click(within(card('Catalyst')).getByRole('button', { name: `${copy.about}: Catalyst` }));
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
