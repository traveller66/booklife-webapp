import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { describeError } from '../../lib/describe-error';
import { AUTOSAVE_DELAY_MS, type Scene, type ScenePatch } from '../../lib/manuscript';
import { makeChapter, makeScene, makeStory } from '../../test/fake-api';
import { useSceneAutosave } from './autosave';

const api = vi.hoisted(() => ({ updateScene: vi.fn() }));
vi.mock('../../lib/manuscript', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/manuscript')>()),
  updateScene: api.updateScene,
}));

const scene = makeScene(makeChapter(makeStory().id), { body: 'She waited.' });

/** A writer's box in miniature: the words typed, and the scene as last saved. */
function useBox(text: string, onSaved: (scene: Scene) => void = () => {}) {
  const [kept, setKept] = useState(scene);
  const patch: ScenePatch = text === kept.body ? {} : { body: text };
  return useSceneAutosave(scene.id, patch, (saved) => {
    setKept(saved);
    onSaved(saved);
  });
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('useSceneAutosave', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    api.updateScene.mockReset();
    api.updateScene.mockImplementation(async (_id: string, patch: ScenePatch) => ({ ...scene, ...patch }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends nothing while the words are as last saved', async () => {
    const { result } = renderHook(() => useBox('She waited.'));
    expect(result.current).toMatchObject({ dirty: false, saveState: 'idle', problem: null });
    await wait(AUTOSAVE_DELAY_MS * 3);
    await act(() => result.current.save());
    expect(api.updateScene).not.toHaveBeenCalled();
  });

  it('waits a moment after the last change, then sends the words once and hears the scene kept', async () => {
    const onSaved = vi.fn();
    const { result, rerender } = renderHook(({ text }) => useBox(text, onSaved), {
      initialProps: { text: 'She waited.' },
    });
    rerender({ text: 'She waited. The mist' });
    expect(result.current.dirty).toBe(true);
    await wait(AUTOSAVE_DELAY_MS - 100);
    // Still typing: the wait starts again from the newest words.
    rerender({ text: 'She waited. The mist rose.' });
    await wait(AUTOSAVE_DELAY_MS - 100);
    expect(api.updateScene).not.toHaveBeenCalled();
    await wait(200);
    expect(api.updateScene).toHaveBeenCalledTimes(1);
    expect(api.updateScene).toHaveBeenCalledWith(scene.id, { body: 'She waited. The mist rose.' });
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ body: 'She waited. The mist rose.' }));
    expect(result.current).toMatchObject({ dirty: false, saveState: 'saved' });
    await wait(AUTOSAVE_DELAY_MS * 2);
    expect(api.updateScene).toHaveBeenCalledTimes(1);
  });

  it('saves at once when asked, and sends nothing more while that save is on its way', async () => {
    let finish: (scene: Scene) => void = () => {};
    api.updateScene.mockImplementation(() => new Promise<Scene>((resolve) => (finish = resolve)));
    const { result, rerender } = renderHook(({ text }) => useBox(text), {
      initialProps: { text: 'She waited.' },
    });
    rerender({ text: 'She left.' });
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.save();
    });
    expect(result.current.saveState).toBe('saving');
    await act(() => result.current.save());
    await wait(AUTOSAVE_DELAY_MS * 2);
    expect(api.updateScene).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish({ ...scene, body: 'She left.' });
      await first;
    });
    expect(result.current).toMatchObject({ dirty: false, saveState: 'saved' });
  });

  it('sends the words typed while a save was on its way, once it is back', async () => {
    const finishes: Array<(scene: Scene) => void> = [];
    api.updateScene.mockImplementation(() => new Promise<Scene>((resolve) => finishes.push(resolve)));
    const { result, rerender } = renderHook(({ text }) => useBox(text), {
      initialProps: { text: 'She waited.' },
    });
    rerender({ text: 'One' });
    await wait(AUTOSAVE_DELAY_MS + 10);
    expect(api.updateScene).toHaveBeenCalledTimes(1);
    // A slow network: more words, and their own wait runs out while the first save is still away.
    rerender({ text: 'One two' });
    await wait(AUTOSAVE_DELAY_MS + 10);
    expect(api.updateScene).toHaveBeenCalledTimes(1);
    await act(async () => finishes[0]!({ ...scene, body: 'One' }));
    expect(result.current.dirty).toBe(true);
    await wait(AUTOSAVE_DELAY_MS + 10);
    expect(api.updateScene).toHaveBeenCalledTimes(2);
    expect(api.updateScene).toHaveBeenLastCalledWith(scene.id, { body: 'One two' });
    await act(async () => finishes[1]!({ ...scene, body: 'One two' }));
    expect(result.current).toMatchObject({ dirty: false, saveState: 'saved' });
  });

  it('says why a save failed, keeps the words waiting, and clears the problem on the next try', async () => {
    const refusal = new Error('The server is having a moment.');
    api.updateScene.mockRejectedValueOnce(refusal);
    const { result, rerender } = renderHook(({ text }) => useBox(text), {
      initialProps: { text: 'She waited.' },
    });
    rerender({ text: 'She left.' });
    await act(() => result.current.save());
    expect(result.current).toMatchObject({
      dirty: true,
      saveState: 'failed',
      problem: describeError(refusal),
    });
    await act(() => result.current.save());
    expect(result.current).toMatchObject({ dirty: false, saveState: 'saved', problem: null });
  });

  it('sends words still waiting when it goes, without waiting for the answer, and nothing when clean', async () => {
    const { rerender, unmount } = renderHook(({ text }) => useBox(text), {
      initialProps: { text: 'She waited.' },
    });
    rerender({ text: 'She left before the timer.' });
    unmount();
    expect(api.updateScene).toHaveBeenCalledWith(scene.id, { body: 'She left before the timer.' });

    api.updateScene.mockClear();
    api.updateScene.mockRejectedValue(new Error('gone'));
    const clean = renderHook(() => useBox('She waited.'));
    clean.unmount();
    expect(api.updateScene).not.toHaveBeenCalled();

    // A refusal after the page has gone has nowhere to show, and throws nowhere either.
    const late = renderHook(({ text }) => useBox(text), { initialProps: { text: 'She waited.' } });
    late.rerender({ text: 'Too late.' });
    late.unmount();
    await wait(10);
    expect(api.updateScene).toHaveBeenCalledTimes(1);
  });
});
