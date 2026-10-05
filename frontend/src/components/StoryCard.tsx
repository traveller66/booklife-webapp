import { Link } from 'react-router';
import { stories, storyKinds, storyStatuses } from '../content/site';
import type { Story } from '../lib/stories';
import { titleCase } from '../lib/text';
import { timeAgo } from '../lib/time';
import { describeChapters, describeWords } from '../lib/words';
import { Icon } from './Icon';
import styles from './StoryCard.module.css';

/**
 * One story on the shelf: title, kind, where it stands, how big the
 * manuscript is, when it was last touched, and the way into the editor.
 * The whole card is the link.
 */
export function StoryCard({ story, now }: { story: Story; now?: Date }) {
  const when = timeAgo(story.updatedAt, now);
  return (
    <li className={`card ${styles.card}`}>
      <Link to={`/stories/${story.id}`} className={styles.link}>
        <span className={styles.title}>{titleCase(story.title)}</span>
        <span className={styles.meta}>
          <span className="pill">{storyKinds[story.kind]}</span>
          <span className="pill pill--blue">{storyStatuses[story.status]}</span>
          {story.archivedAt ? <span className="pill">{stories.putAway}</span> : null}
        </span>
        <span className={styles.size}>
          {describeChapters(story.chapterCount)} · {describeWords(story.wordCount)}
        </span>
        <span className={styles.edited}>
          <time dateTime={story.updatedAt}>
            {stories.edited} {when}
          </time>
        </span>
        <span className={styles.open}>
          <Icon name="pen" size={18} />
          {stories.open}
          <Icon name="arrowRight" size={18} className={styles.arrow} />
        </span>
      </Link>
    </li>
  );
}
