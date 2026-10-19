import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/api';
import { describeError } from '../../lib/describe-error';
import { recallDraft } from '../../lib/drafts';
import { AUTOSAVE_DELAY_MS, type Scene, type ScenePatch } from '../../lib/manuscript';
import { makeChapter, makeScene, makeStory } from '../../test/fake-api';
import { isPassing, RETRY_DELAYS_MS, useSceneAutosave } from './autosave';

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
    localStorage.clear();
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

  it('tries again by itself, later and later, when the workshop is away, and stops once it answers', async () => {
    const away = new ApiError('unreachable', 'The workshop could not be reached.');
    api.updateScene.mockRejectedValue(away);
    const { result, rerender } = renderHook(({ text }) => useBox(text), {
      initialProps: { text: 'She waited.' },
    });
    rerender({ text: 'She left.' });
    await wait(AUTOSAVE_DELAY_MS + 10);
    expect(api.updateScene).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ dirty: true, saveState: 'failed', retrying: true });
    expect(result.current.problem).toBe(describeError(away));

    // Not after the usual moment: after the first retry delay.
    await wait(AUTOSAVE_DELAY_MS + 10);
    expect(api.updateScene).toHaveBeenCalledTimes(1);
    await wait(RETRY_DELAYS_MS[0] - AUTOSAVE_DELAY_MS);
    expect(api.updateScene).toHaveBeenCalledTimes(2);
    await wait(RETRY_DELAYS_MS[1] + 10);
    expect(api.updateScene).toHaveBeenCalledTimes(3);
    await wait(RETRY_DELAYS_MS[2] + 10);
    expect(api.updateScene).toHaveBeenCalledTimes(4);
    // Then every minute, for as long as it takes.
    await wait(RETRY_DELAYS_MS[3] + 10);
    expect(api.updateScene).toHaveBeenCalledTimes(5);
    await wait(RETRY_DELAYS_MS[3] + 10);
    expect(api.updateScene).toHaveBeenCalledTimes(6);

    // The workshop is back: the next try lands, and the hook is quiet again.
    api.updateScene.mockImplementation(async (_id: string, patch: ScenePatch) => ({ ...scene, ...patch }));
    await wait(RETRY_DELAYS_MS[3] + 10);
    expect(api.updateScene).toHaveBeenCalledTimes(7);
    expect(result.current).toMatchObject({
      dirty: false,
      saveState: 'saved',
      retrying: false,
      problem: null,
    });
    await wait(RETRY_DELAYS_MS[3] * 2);
    expect(api.updateScene).toHaveBeenCalledTimes(7);
  });

  it('treats a server fault and "too fast" as passing, a refusal and a lost session as not', () => {
    expect(isPassing(new ApiError('unreachable', 'x'))).toBe(true);
    expect(isPassing(new ApiError('failed', 'x', [], 500))).toBe(true);
    expect(isPassing(new ApiError('failed', 'x', [], 503))).toBe(true);
    expect(isPassing(new ApiError('refused', 'x', [], 429))).toBe(true);
    expect(isPassing(new ApiError('refused', 'x', [], 403))).toBe(false);
    expect(isPassing(new ApiError('invalid', 'x', [], 400))).toBe(false);
    expect(isPassing(new ApiError('not_found', 'x', [], 404))).toBe(false);
    expect(isPassing(new ApiError('signed_out', 'x', [], 401))).toBe(false);
    expect(isPassing(new Error('a bug'))).toBe(false);
  });

  it('does not retry a refusal by itself; typing on sends the new words as usual', async () => {
    api.updateScene.mockRejectedValueOnce(
      new ApiError('invalid', 'Refused.', [{ path: 'body', message: 'Too long.' }], 400),
    );
    const { result, rerender } = renderHook(({ text }) => useBox(text), {
      initialProps: { text: 'She waited.' },
    });
    rerender({ text: 'Too long.' });
    await wait(AUTOSAVE_DELAY_MS + 10);
    expect(result.current).toMatchObject({ saveState: 'failed', retrying: false, problem: 'Too long.' });
    await wait(RETRY_DELAYS_MS[3] * 2);
    expect(api.updateScene).toHaveBeenCalledTimes(1);
    rerender({ text: 'Short.' });
    await wait(AUTOSAVE_DELAY_MS + 10);
    expect(api.updateScene).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({ saveState: 'saved', retrying: false });
  });

  it('typing on after a passing failure sends after the usual moment, not the longer wait', async () => {
    api.updateScene.mockRejectedValueOnce(new ApiError('unreachable', 'x'));
    const { rerender } = renderHook(({ text }) => useBox(text), { initialProps: { text: 'She waited.' } });
    rerender({ text: 'She left.' });
    await wait(AUTOSAVE_DELAY_MS + 10);
    expect(api.updateScene).toHaveBeenCalledTimes(1);
    rerender({ text: 'She left at dawn.' });
    await wait(AUTOSAVE_DELAY_MS + 10);
    expect(api.updateScene).toHaveBeenCalledTimes(2);
    expect(api.updateScene).toHaveBeenLastCalledWith(scene.id, { body: 'She left at dawn.' });
  });

  it('keeps the unsaved words in the browser until the server has them', async () => {
    const { rerender } = renderHook(({ text }) => useBox(text), { initialProps: { text: 'She waited.' } });
    expect(recallDraft(scene.id)).toBeNull();
    rerender({ text: 'She left.' });
    expect(recallDraft(scene.id)?.patch).toEqual({ body: 'She left.' });
    rerender({ text: 'She left at dawn.' });
    expect(recallDraft(scene.id)?.patch).toEqual({ body: 'She left at dawn.' });
    await wait(AUTOSAVE_DELAY_MS + 10);
    expect(recallDraft(scene.id)).toBeNull();
    // Words undone back to what was saved need no keeping either.
    rerender({ text: 'She left at dawn. And' });
    expect(recallDraft(scene.id)).not.toBeNull();
    rerender({ text: 'She left at dawn.' });
    expect(recallDraft(scene.id)).toBeNull();
  });

  it('keeps the draft when a save fails, and when the page goes before the words landed', async () => {
    api.updateScene.mockRejectedValue(new ApiError('unreachable', 'x'));
    const first = renderHook(({ text }) => useBox(text), { initialProps: { text: 'She waited.' } });
    first.rerender({ text: 'Kept.' });
    await wait(AUTOSAVE_DELAY_MS + 10);
    expect(recallDraft(scene.id)?.patch).toEqual({ body: 'Kept.' });
    first.unmount();
    await wait(10);
    expect(recallDraft(scene.id)?.patch).toEqual({ body: 'Kept.' });

    // When the leaving save lands, the draft goes with it.
    api.updateScene.mockImplementation(async (_id: string, patch: ScenePatch) => ({ ...scene, ...patch }));
    const second = renderHook(({ text }) => useBox(text), { initialProps: { text: 'She waited.' } });
    second.rerender({ text: 'Landed.' });
    second.unmount();
    await wait(10);
    expect(recallDraft(scene.id)).toBeNull();
  });
});
