import { useId, useState, type FormEvent } from 'react';
import { editor, sceneStatuses, tensionLabels } from '../content/site';
import type { Character } from '../lib/characters';
import { describeError } from '../lib/describe-error';
import {
  detailsOf,
  diffSceneDetails,
  SCENE_GOAL_MAX,
  SCENE_LOCATION_MAX,
  SCENE_SUMMARY_MAX,
  SCENE_STATUSES,
  TENSIONS,
  updateScene,
  type Scene,
  type SceneDetailsDraft,
  type SceneSummary,
} from '../lib/manuscript';
import { Icon } from './Icon';
import styles from './SceneDetailsForm.module.css';

const copy = editor.scene;

/**
 * The outline of one scene, editable: what happens, what it is for, where,
 * through whose eyes (the cast), and how tense. Used on the outline page and
 * under the writing page. Save sends only the fields that changed. Field ids
 * are unique per form, so several can sit on one page.
 */
export function SceneDetailsForm({
  scene,
  cast,
  onSaved,
}: {
  scene: SceneSummary;
  cast: Character[];
  onSaved: (scene: Scene) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<SceneDetailsDraft>(() => detailsOf(scene));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const set = <K extends keyof SceneDetailsDraft>(key: K, value: SceneDetailsDraft[K]) => {
    setNote(null);
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const patch = diffSceneDetails(scene, draft);
    if (Object.keys(patch).length === 0) {
      setNote(copy.nothingToSave);
      return;
    }
    setBusy(true);
    setProblem(null);
    setNote(null);
    try {
      const saved = await updateScene(scene.id, patch);
      setDraft(detailsOf(saved));
      setNote(copy.saved);
      onSaved(saved);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={save} noValidate aria-label={editor.write.about}>
      <div className="field">
        <label htmlFor={`${id}-summary`}>{copy.summaryLabel}</label>
        <textarea
          id={`${id}-summary`}
          className={`input ${styles.short}`}
          value={draft.summary}
          maxLength={SCENE_SUMMARY_MAX}
          aria-describedby={`${id}-summary-hint`}
          onChange={(event) => set('summary', event.target.value)}
        />
        <span id={`${id}-summary-hint`} className="hint">
          {copy.summaryHint}
        </span>
      </div>
      <div className="field">
        <label htmlFor={`${id}-goal`}>{copy.goalLabel}</label>
        <textarea
          id={`${id}-goal`}
          className={`input ${styles.short}`}
          value={draft.goal}
          maxLength={SCENE_GOAL_MAX}
          aria-describedby={`${id}-goal-hint`}
          onChange={(event) => set('goal', event.target.value)}
        />
        <span id={`${id}-goal-hint`} className="hint">
          {copy.goalHint}
        </span>
      </div>
      <div className={styles.row}>
        <div className="field">
          <label htmlFor={`${id}-location`}>{copy.locationLabel}</label>
          <input
            id={`${id}-location`}
            className="input"
            type="text"
            value={draft.location}
            maxLength={SCENE_LOCATION_MAX}
            autoComplete="off"
            aria-describedby={`${id}-location-hint`}
            onChange={(event) => set('location', event.target.value)}
          />
          <span id={`${id}-location-hint`} className="hint">
            {copy.locationHint}
          </span>
        </div>
        <div className="field">
          <label htmlFor={`${id}-pov`}>{copy.povLabel}</label>
          <select
            id={`${id}-pov`}
            className="input"
            value={draft.povCharacterId}
            onChange={(event) => set('povCharacterId', event.target.value)}
          >
            <option value="">{copy.povNone}</option>
            {cast.map((character) => (
              <option key={character.id} value={character.id}>
                {character.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-tension`}>{copy.tensionLabel}</label>
          <select
            id={`${id}-tension`}
            className="input"
            value={draft.tension}
            onChange={(event) => set('tension', event.target.value)}
          >
            <option value="">{copy.tensionNone}</option>
            {TENSIONS.map((level) => (
              <option key={level} value={String(level)}>
                {level} · {tensionLabels[level]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-status`}>{copy.statusLabel}</label>
          <select
            id={`${id}-status`}
            className="input"
            value={draft.status}
            onChange={(event) => set('status', event.target.value)}
          >
            <option value="">{copy.statusNone}</option>
            {SCENE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {sceneStatuses[status]}
              </option>
            ))}
          </select>
        </div>
      </div>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <p className={styles.note} role="status">
        {note ?? ''}
      </p>
      <button type="submit" className="btn btn-primary" disabled={busy}>
        <Icon name="check" size={18} />
        {busy ? copy.saving : copy.save}
      </button>
    </form>
  );
}
