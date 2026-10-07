import { useCallback, useEffect, useRef, useState } from 'react';
import { describeError } from '../../lib/describe-error';
import { AUTOSAVE_DELAY_MS, updateScene, type Scene, type ScenePatch } from '../../lib/manuscript';

export type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

export interface SceneAutosave {
  /** True while the patch holds anything the server has not been sent. */
  dirty: boolean;
  saveState: SaveState;
  /** The server's refusal, or why it could not be reached, in words for the writer. */
  problem: string | null;
  /** Send the patch now (Ctrl+S, the Save button). Does nothing when clean or already saving. */
  save(): Promise<void>;
}

/**
 * A scene's words saving themselves (step 14b, shared since 29b by the
 * writing page and the chapter read as one). The caller works out the patch
 * (what differs from the scene as last saved) each render; the hook sends it
 * a moment after it last changed, on `save()`, and, without waiting, when
 * the component goes with changes pending. `onSaved` hears the scene as the
 * server kept it, so the caller's "last saved" moves on and the patch empties.
 */
export function useSceneAutosave(
  sceneId: string,
  patch: ScenePatch,
  onSaved: (scene: Scene) => void,
): SceneAutosave {
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [problem, setProblem] = useState<string | null>(null);
  const dirty = Object.keys(patch).length > 0;
  // The patch as text, so the timer restarts when the words change and not on every render.
  const key = JSON.stringify(patch);

  // What the latest render knows, for the timer, the unmount flush and a save that ends later.
  const latest = useRef({ patch, saving: false, onSaved });
  latest.current.patch = patch;
  latest.current.onSaved = onSaved;

  const save = useCallback(async () => {
    const pending = latest.current.patch;
    if (Object.keys(pending).length === 0 || latest.current.saving) return;
    latest.current.saving = true;
    setSaveState('saving');
    setProblem(null);
    try {
      const saved = await updateScene(sceneId, pending);
      setSaveState('saved');
      latest.current.onSaved(saved);
    } catch (error) {
      setSaveState('failed');
      setProblem(describeError(error));
    } finally {
      latest.current.saving = false;
    }
  }, [sceneId]);

  // Save a moment after the last change, and again after a save that ends with
  // newer words waiting (typed while it was on its way).
  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [key, dirty, save, saveState]);

  // Leaving with changes pending: send them, without waiting.
  useEffect(
    () => () => {
      const pending = latest.current.patch;
      if (Object.keys(pending).length > 0 && !latest.current.saving) {
        updateScene(sceneId, pending).catch(() => {
          // Nothing left to show it on; the next visit shows what was kept.
        });
      }
    },
    [sceneId],
  );

  return { dirty, saveState, problem, save };
}
