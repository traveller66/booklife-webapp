import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { stories } from '../content/site';
import styles from './BackendNotice.module.css';

/** How long the notice waits before trying again by itself, once: long enough for a sleeping host to wake. */
export const WAKE_RETRY_MS = 8_000;

/**
 * Shown when no backend answered: the network failed, or the static host
 * served the page itself for /api/.... Says what happened in the reader's
 * terms and offers to try again. On the live site the backend sleeps after
 * a quiet spell and takes a moment to wake, so with `autoRetry` the notice
 * tries once more by itself after a short wait; the page passes it only on
 * the first attempt, so a backend that is truly away never loops.
 */
export function BackendNotice({ onRetry, autoRetry = false }: { onRetry: () => void; autoRetry?: boolean }) {
  const [waiting, setWaiting] = useState(autoRetry);

  useEffect(() => {
    if (!autoRetry) return;
    const timer = setTimeout(() => {
      setWaiting(false);
      onRetry();
    }, WAKE_RETRY_MS);
    return () => clearTimeout(timer);
  }, [autoRetry, onRetry]);

  return (
    <section className={`card ${styles.notice}`} aria-labelledby="unreachable-heading" role="status">
      <span className={styles.icon}>
        <Icon name="leaf" size={26} />
      </span>
      <div className={styles.text}>
        <h2 id="unreachable-heading">{stories.unreachable.heading}</h2>
        <p>{stories.unreachable.text}</p>
        {waiting ? <p className={styles.waiting}>{stories.unreachable.waking}</p> : null}
      </div>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => {
          setWaiting(false);
          onRetry();
        }}
      >
        {stories.unreachable.retry}
      </button>
    </section>
  );
}
