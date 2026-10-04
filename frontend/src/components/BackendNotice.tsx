import { Icon } from './Icon';
import { stories } from '../content/site';
import styles from './BackendNotice.module.css';

/**
 * Shown when no backend answered: the network failed, or the static host
 * served the page itself for /api/.... Says what happened in the reader's
 * terms and offers to try again.
 */
export function BackendNotice({ onRetry }: { onRetry: () => void }) {
  return (
    <section className={`card ${styles.notice}`} aria-labelledby="unreachable-heading" role="status">
      <span className={styles.icon}>
        <Icon name="leaf" size={26} />
      </span>
      <div className={styles.text}>
        <h2 id="unreachable-heading">{stories.unreachable.heading}</h2>
        <p>{stories.unreachable.text}</p>
      </div>
      <button type="button" className="btn btn-secondary" onClick={onRetry}>
        {stories.unreachable.retry}
      </button>
    </section>
  );
}
