import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { SceneDetailsForm } from '../../components/SceneDetailsForm';
import { editor, tensionLabels } from '../../content/site';
import { listCharacters, type Character } from '../../lib/characters';
import { chapterLabel, isTension, sceneLabel, withScene, type SceneSummary } from '../../lib/manuscript';
import { describeWords } from '../../lib/words';
import { useEditor } from './context';
import styles from './OutlineView.module.css';

const copy = editor.outline;

/**
 * The outline: every scene as a card under its chapter, with what happens,
 * what it is for, where, through whose eyes and how tense, each card
 * editable in place. The cast is fetched once for the point-of-view names.
 */
export function OutlineView() {
  const { story, manuscript, reload, setChapters } = useEditor();
  const [cast, setCast] = useState<Character[]>([]);
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listCharacters(story.id)
      .then((characters) => {
        if (!cancelled) setCast(characters);
      })
      .catch(() => {
        // Without the cast, a point of view shows as "no point of view yet"; the outline still works.
      });
    return () => {
      cancelled = true;
    };
  }, [story.id]);

  const nameOf = (id: string | null) => cast.find((c) => c.id === id)?.name ?? null;

  return (
    <section className={styles.view} aria-labelledby="outline-heading">
      <header className={`mist ${styles.head}`}>
        <h2 id="outline-heading">{copy.heading}</h2>
        <p className={styles.intro}>{copy.intro}</p>
      </header>

      {manuscript.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.loading}
        </p>
      ) : null}
      {manuscript.state === 'failed' ? (
        <div className={`alert ${styles.failed}`} role="alert">
          <p>{manuscript.message}</p>
          {manuscript.retry ? (
            <button type="button" className="btn btn-secondary" onClick={() => void reload()}>
              Try again
            </button>
          ) : null}
        </div>
      ) : null}
      {manuscript.state === 'ready' && manuscript.chapters.length === 0 ? (
        <p className={`mist ${styles.quiet}`}>
          {copy.empty} <Link to={`/stories/${story.id}/manuscript`}>{editor.nav.manuscript}</Link>
        </p>
      ) : null}
      {manuscript.state === 'ready' && manuscript.chapters.length > 0
        ? manuscript.chapters.map((chapter, index) => (
            <section key={chapter.id} className={styles.chapter} aria-labelledby={`outline-${chapter.id}`}>
              <h3 id={`outline-${chapter.id}`} className={`mist ${styles.chapterTitle}`}>
                <span className="eyebrow">Chapter {index + 1}</span>
                {chapterLabel(chapter, index)}
              </h3>
              {chapter.summary ? <p className={`mist ${styles.chapterSummary}`}>{chapter.summary}</p> : null}
              {chapter.scenes.length === 0 ? (
                <p className={`mist ${styles.quiet}`}>{copy.noScenes}</p>
              ) : (
                <ol className={styles.scenes}>
                  {chapter.scenes.map((scene, sceneIndex) => (
                    <SceneCard
                      key={scene.id}
                      storyId={story.id}
                      scene={scene}
                      name={sceneLabel(scene, sceneIndex)}
                      povName={nameOf(scene.povCharacterId)}
                      cast={cast}
                      editing={editing === scene.id}
                      onToggle={() => setEditing((current) => (current === scene.id ? null : scene.id))}
                      onSaved={(saved) => {
                        setChapters(withScene(manuscript.chapters, saved));
                        setEditing(null);
                      }}
                    />
                  ))}
                </ol>
              )}
            </section>
          ))
        : null}
    </section>
  );
}

function SceneCard({
  storyId,
  scene,
  name,
  povName,
  cast,
  editing,
  onToggle,
  onSaved,
}: {
  storyId: string;
  scene: SceneSummary;
  name: string;
  povName: string | null;
  cast: Character[];
  editing: boolean;
  onToggle: () => void;
  onSaved: (scene: SceneSummary) => void;
}) {
  const tension = scene.tension !== null && isTension(scene.tension) ? scene.tension : null;
  return (
    <li className={`card ${styles.scene}`}>
      <div className={styles.sceneHead}>
        <h4 className={styles.sceneName}>{name}</h4>
        <span className={styles.words}>{describeWords(scene.wordCount)}</span>
        <div className={styles.sceneTools}>
          <Link to={`/stories/${storyId}/write/${scene.id}`} className="btn btn-secondary">
            <Icon name="pen" size={18} />
            {copy.write}
          </Link>
          <button
            type="button"
            className="btn btn-secondary"
            aria-expanded={editing}
            aria-label={`${editing ? copy.close : copy.edit}: ${name}`}
            onClick={onToggle}
          >
            <Icon name={editing ? 'close' : 'list'} size={18} />
            {editing ? copy.close : copy.edit}
          </button>
        </div>
      </div>
      {editing ? (
        <SceneDetailsForm scene={scene} cast={cast} onSaved={onSaved} />
      ) : (
        <dl className={styles.facts}>
          <div className={`${styles.fact} ${styles.wide}`}>
            <dt>{editor.scene.summaryLabel}</dt>
            <dd className={scene.summary ? styles.prose : styles.unsaid}>{scene.summary || copy.unsaid}</dd>
          </div>
          <div className={`${styles.fact} ${styles.wide}`}>
            <dt>{editor.scene.goalLabel}</dt>
            <dd className={scene.goal ? styles.prose : styles.unsaid}>{scene.goal || copy.unsaid}</dd>
          </div>
          <div className={styles.fact}>
            <dt>{editor.scene.locationLabel}</dt>
            <dd className={scene.location ? '' : styles.unsaid}>{scene.location || copy.nowhere}</dd>
          </div>
          <div className={styles.fact}>
            <dt>{editor.scene.povLabel}</dt>
            <dd className={povName ? '' : styles.unsaid}>{povName ?? copy.noPov}</dd>
          </div>
          <div className={styles.fact}>
            <dt>{editor.scene.tensionLabel}</dt>
            <dd>
              {tension ? (
                <span className={`pill ${tension >= 4 ? 'pill--blue' : ''}`}>
                  {tension} · {tensionLabels[tension]}
                </span>
              ) : (
                <span className={styles.unsaid}>{copy.unsaid}</span>
              )}
            </dd>
          </div>
        </dl>
      )}
    </li>
  );
}
