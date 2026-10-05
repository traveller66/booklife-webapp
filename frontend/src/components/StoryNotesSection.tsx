import { Link } from 'react-router';
import { notebook } from '../content/site';
import { Icon } from './Icon';
import styles from './StoryWorldSection.module.css';

const copy = notebook.storyNotes;

/**
 * The notes on a story, from its overview: a way into the Notebook filtered
 * to this story. Notes are jotted from the header (Jot ties them to the
 * story open at the time) or on the Notebook itself. Only a link, so the
 * overview asks the server for nothing more.
 */
export function StoryNotesSection({ storyId }: { storyId: string }) {
  return (
    <section className={styles.section} aria-labelledby="story-notes-heading">
      <header className={`mist ${styles.head}`}>
        <h2 id="story-notes-heading">{copy.heading}</h2>
        <p className={styles.intro}>{copy.intro}</p>
      </header>
      <div className={`card ${styles.card}`}>
        <div className={styles.links}>
          <Link to={`/notebook?story=${encodeURIComponent(storyId)}`} className="btn btn-secondary">
            <Icon name="notebook" size={18} />
            {copy.open}
          </Link>
        </div>
      </div>
    </section>
  );
}
