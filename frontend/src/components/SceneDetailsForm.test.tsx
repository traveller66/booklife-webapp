import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { editor } from '../content/site';
import { stripBody } from '../lib/manuscript';
import { fakeApi, makeChapter, makeCharacter, makeScene, makeStory, type FakeApi } from '../test/fake-api';
import { SceneDetailsForm } from './SceneDetailsForm';

const copy = editor.scene;

describe('SceneDetailsForm', () => {
  let api: FakeApi;
  const story = makeStory();
  const chapter = makeChapter(story.id);
  const wren = makeCharacter(story.id, { name: 'Wren' });
  const ash = makeCharacter(story.id, { name: 'Ash' });

  afterEach(() => {
    api?.restore();
  });

  function setup(overrides = {}) {
    const scene = makeScene(chapter, {
      summary: 'Wren waits.',
      tension: 2,
      povCharacterId: wren.id,
      ...overrides,
    });
    api = fakeApi({ stories: [story], characters: [wren, ash], chapters: [chapter], scenes: [scene] });
    const onSaved = vi.fn();
    render(<SceneDetailsForm scene={stripBody(scene)} cast={[ash, wren]} onSaved={onSaved} />);
    return { scene, onSaved };
  }

  it('shows every field as stored, with the cast and the five tensions to choose from', () => {
    setup();
    expect(screen.getByLabelText(copy.summaryLabel)).toHaveValue('Wren waits.');
    expect(screen.getByLabelText(copy.goalLabel)).toHaveValue('');
    expect(screen.getByLabelText(copy.locationLabel)).toHaveValue('');
    expect(screen.getByLabelText(copy.povLabel)).toHaveValue(wren.id);
    expect(screen.getByLabelText(copy.tensionLabel)).toHaveValue('2');
    const pov = screen.getByLabelText(copy.povLabel) as HTMLSelectElement;
    expect([...pov.options].map((o) => o.textContent)).toEqual([copy.povNone, 'Ash', 'Wren']);
    const tension = screen.getByLabelText(copy.tensionLabel) as HTMLSelectElement;
    expect([...tension.options].map((o) => o.textContent)).toEqual([
      copy.tensionNone,
      '1 · Calm',
      '2 · Stirring',
      '3 · Rising',
      '4 · Tense',
      '5 · Crisis',
    ]);
  });

  it('saves only what changed, trims the place, and hands the saved scene back', async () => {
    const { scene, onSaved } = setup();
    fireEvent.change(screen.getByLabelText(copy.goalLabel), { target: { value: 'Show her patience.' } });
    fireEvent.change(screen.getByLabelText(copy.locationLabel), { target: { value: '  The lane ' } });
    fireEvent.change(screen.getByLabelText(copy.tensionLabel), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText(copy.povLabel), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: copy.save }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(copy.saved));
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/scenes/${scene.id}`,
      body: { goal: 'Show her patience.', location: 'The lane', povCharacterId: null, tension: 5 },
    });
    expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ id: scene.id, goal: 'Show her patience.', location: 'The lane', tension: 5 }),
    );
    expect(screen.getByLabelText(copy.locationLabel)).toHaveValue('The lane');
  });

  it('says when nothing changed, without calling the server', async () => {
    const { onSaved } = setup();
    fireEvent.click(screen.getByRole('button', { name: copy.save }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(copy.nothingToSave));
    expect(api.calls).toHaveLength(0);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('shows the server’s refusal in its own words', async () => {
    setup();
    api.fail({ status: 400, body: { error: 'Refused.', issues: [{ path: 'goal', message: 'Too long.' }] } });
    fireEvent.change(screen.getByLabelText(copy.goalLabel), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: copy.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too long.');
  });

  it('keeps hostile text as text', async () => {
    const { onSaved } = setup();
    fireEvent.change(screen.getByLabelText(copy.summaryLabel), { target: { value: '<b>bold</b>' } });
    fireEvent.click(screen.getByRole('button', { name: copy.save }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(screen.getByLabelText(copy.summaryLabel)).toHaveValue('<b>bold</b>');
    expect(document.querySelector('b')).toBeNull();
  });

  it('has no axe violations', async () => {
    setup();
    const results = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations).toEqual([]);
  });
});
