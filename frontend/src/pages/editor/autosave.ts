import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../lib/api';
import { describeError } from '../../lib/describe-error';
import { forgetDraft, rememberDraft } from '../../lib/drafts';
import { AUTOSAVE_DELAY_MS, updateScene, type Scene, type ScenePatch } from '../../lib/manuscript';

export type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

/**
 * How long after a save failed for a passing reason the hook tries again by
 * itself, with nothing typed in between: soon, then later, then every
 * minute until the workshop answers (step 33).
 */
export const RETRY_DELAYS_MS = [5_000, 15_000, 45_000, 60_000] as const;

export interface SceneAutosave {
  /** True while the patch holds anything the server has not been sent. */
  dirty: boolean;
  saveState: SaveState;
  /** The server's refusal, or why it could not be reached, in words for the writer. */
  problem: string | null;
  /** True when the last save failed for a passing reason (the workshop away) and the hook will try again by itself. */
  retrying: boolean;
  /** Send the patch now (Ctrl+S, the Save button). Does nothing when clean or already saving. */
  save(): Promise<void>;
}

/**
 * A failure worth trying again without being asked: no answer at all, a
 * server fault, or "too many requests". A refusal of the words themselves
 * (400), a scene that is gone (404) or a session that has ended (401) is
 * not: trying again would only fail the same way.
 */
export function isPassing(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.kind === 'unreachable') return true;
  return error.status !== undefined && (error.status >= 500 || error.status === 429);
}

/**
 * A scene's words saving themselves (step 14b, shared since 29b by the
 * writing page and the chapter read as one). The caller works out the patch
 * (what differs from the scene as last saved) each render; the hook sends it
 * a moment after it last changed, on `save()`, and, without waiting, when
 * the component goes with changes pending. `onSaved` hears the scene as the
 * server kept it, so the caller's "last saved" moves on and the patch empties.
 *
 * Since step 33 the words are never lost to a workshop that is away: while
 * the patch is dirty it is remembered in the browser (`lib/drafts.ts`) and
 * forgotten once the server has it, so the next visit can offer it back;
 * and a save that failed for a passing reason is tried again by itself,
 * later and later, until it lands or the writer types on.
 */
export function useSceneAutosave(
  sceneId: string,
  patch: ScenePatch,
  onSaved: (scene: Scene) => void,
): SceneAutosave {
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [problem, setProblem] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  // Counts failed saves, so the timer is armed again even when the state reads the same as before.
  const [attempt, setAttempt] = useState(0);
  const dirty = Object.keys(patch).length > 0;
  // The patch as text, so the timer restarts when the words change and not on every render.
  const key = JSON.stringify(patch);

  // What the latest render knows, for the timer, the unmount flush and a save that ends later.
  const latest = useRef({ patch, saving: false, onSaved, passingFailures: 0, failedKey: '' });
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
      latest.current.passingFailures = 0;
      forgetDraft(sceneId);
      setRetrying(false);
      setSaveState('saved');
      latest.current.onSaved(saved);
    } catch (error) {
      const passing = isPassing(error);
      latest.current.passingFailures = passing ? latest.current.passingFailures + 1 : 0;
      latest.current.failedKey = JSON.stringify(pending);
      setRetrying(passing);
      setAttempt((n) => n + 1);
      setSaveState('failed');
      setProblem(describeError(error));
    } finally {
      latest.current.saving = false;
    }
  }, [sceneId]);

  // While there is something the server lacks, the browser holds a copy; once there is not, it lets go.
  useEffect(() => {
    if (dirty) rememberDraft(sceneId, patch);
    else forgetDraft(sceneId);
    // `key` is the patch as text: the same words are not written twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneId, key, dirty]);

  // Save a moment after the last change, and again after a save that ends with
  // newer words waiting (typed while it was on its way). After a passing
  // failure with the same words still waiting, wait longer each time.
  useEffect(() => {
    if (!dirty) return;
    const { passingFailures, failedKey } = latest.current;
    const sameWords = saveState === 'failed' && failedKey === key;
    // Refused words are not sent again until they change or the writer asks; before step 33 they were, every moment.
    if (sameWords && passingFailures === 0) return;
    const delay = sameWords
      ? RETRY_DELAYS_MS[Math.min(passingFailures, RETRY_DELAYS_MS.length) - 1]!
      : AUTOSAVE_DELAY_MS;
    const timer = setTimeout(() => void save(), delay);
    return () => clearTimeout(timer);
  }, [key, dirty, save, saveState, attempt]);

  // Leaving with changes pending: send them, without waiting. The draft stays
  // remembered until the server has them, so nothing is lost if this fails.
  useEffect(
    () => () => {
      const pending = latest.current.patch;
      if (Object.keys(pending).length > 0 && !latest.current.saving) {
        updateScene(sceneId, pending)
          .then(() => forgetDraft(sceneId))
          .catch(() => {
            // Nothing left to show it on; the draft is offered back on the next visit.
          });
      }
    },
    [sceneId],
  );

  return { dirty, saveState, problem, retrying, save };
}
