import { Link } from 'react-router';
import { notebook as copy } from '../content/site';
import { noteHeading, type NoteSummary } from '../lib/notes';
import { titleCase } from '../lib/text';
import { timeAgo } from '../lib/time';
import styles from './NoteCard.module.css';

/**
 * One note in the Notebook's list: what it is called, its first lines, its
 * tags, the story it is tied to and when it was last changed. The heading
 * links to the note; the story links to every note on that story.
 */
export function NoteCard({ note }: { note: NoteSummary }) {
  const titled = note.title.trim() !== '';
  const heading = noteHeading(note) || copy.list.untitled;
  // Without a title the heading is the body's first line, so the excerpt starts after it.
  const excerpt = titled ? note.excerpt : note.excerpt.trim().slice(heading.replace(/…$/, '').length).trim();
  return (
    <li className={`card ${styles.card}`}>
      <h3 className={styles.heading}>
        <Link to={`/notebook/${note.id}`} className={styles.link}>
          {titled ? titleCase(heading) : heading}
        </Link>
      </h3>
      {excerpt ? <p className={styles.excerpt}>{excerpt}</p> : null}
      {note.tags.length > 0 ? (
        <ul className={styles.tags} aria-label="Tags">
          {note.tags.map((tag) => (
            <li key={tag} className="pill">
              {tag}
            </li>
          ))}
        </ul>
      ) : null}
      <p className={styles.meta}>
        {note.storyId && note.storyTitle ? (
          <>
            <Link to={`/notebook?story=${encodeURIComponent(note.storyId)}`} className={styles.story}>
              {titleCase(note.storyTitle)}
            </Link>
            <span aria-hidden="true"> · </span>
          </>
        ) : null}
        <time dateTime={note.updatedAt}>
          {copy.list.edited} {timeAgo(note.updatedAt)}
        </time>
      </p>
    </li>
  );
}
