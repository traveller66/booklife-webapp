import { Link } from 'react-router';
import { worlds as copy } from '../content/site';
import { titleCase } from '../lib/text';
import { timeAgo } from '../lib/time';
import { describeEntries, describeStoriesSetHere, type World } from '../lib/worlds';
import { Icon } from './Icon';
import styles from './WorldCard.module.css';

/**
 * One world in the list: its name, the first lines of its description, how
 * much is in it and how many stories are set there, when it was last
 * touched, and the way in. The whole card is the link.
 */
export function WorldCard({ world, now }: { world: World; now?: Date }) {
  return (
    <li className={`card ${styles.card}`}>
      <Link to={`/worlds/${world.id}`} className={styles.link}>
        <span className={styles.name}>{titleCase(world.name)}</span>
        {world.description ? <span className={styles.description}>{world.description}</span> : null}
        <span className={styles.size}>
          {describeEntries(world.entryCount)} · {describeStoriesSetHere(world.storyCount)}
        </span>
        <span className={styles.edited}>
          <time dateTime={world.updatedAt}>
            {copy.list.edited} {timeAgo(world.updatedAt, now)}
          </time>
        </span>
        <span className={styles.open}>
          <Icon name="globe" size={18} />
          {copy.list.open}
          <Icon name="arrowRight" size={18} className={styles.arrow} />
        </span>
      </Link>
    </li>
  );
}
