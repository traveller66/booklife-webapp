import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { editor } from '../../content/site';
import { forgetDraft, recallDraft, worthRestoring, type Draft } from '../../lib/drafts';
import type { Scene } from '../../lib/manuscript';
import { timeAgo } from '../../lib/time';
import styles from './DraftNotice.module.css';

const copy = editor.write.recover;

/**
 * Words this browser kept from an earlier visit that the workshop never got
 * (step 33): shown once above a scene's box when they differ from the scene
 * as the server has it, with the choice to put them back in the box (the
 * autosave then sends them) or to let them go. Looked up once, when the
 * scene opens; nothing here touches the network.
 */
export function DraftNotice({
  scene,
  onRestore,
}: {
  scene: Pick<Scene, 'id' | 'title' | 'body'>;
  onRestore: (draft: Draft['patch']) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(() => worthRestoring(recallDraft(scene.id), scene));
  if (!draft) return null;
  return (
    <section className={`card ${styles.notice}`} aria-labelledby={`draft-${scene.id}`}>
      <h3 id={`draft-${scene.id}`} className={styles.heading}>
        <Icon name="leaf" size={18} />
        {copy.heading}
      </h3>
      <p className={styles.text}>
        {copy.text} <time dateTime={draft.at}>{timeAgo(draft.at)}</time>.
      </p>
      <div className={styles.actions}>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            onRestore(draft.patch);
            setDraft(null);
          }}
        >
          <Icon name="check" size={18} />
          {copy.restore}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            forgetDraft(scene.id);
            setDraft(null);
          }}
        >
          {copy.discard}
        </button>
      </div>
    </section>
  );
}
