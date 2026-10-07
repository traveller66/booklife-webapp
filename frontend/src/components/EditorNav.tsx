import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { editor as copy } from '../content/site';
import type { ManuscriptChapter } from '../lib/manuscript';
import { manuscriptScenes, manuscriptWords } from '../lib/manuscript';
import { describeChapters, describePages, describeWords, percentOfTarget } from '../lib/words';
import styles from './EditorNav.module.css';
import { Icon, type IconName } from './Icon';

const grouped = new Intl.NumberFormat('en-GB');

/**
 * The rail of the book editor: the parts of the book, the book itself (the
 * binder, given by the shell), and the book's size. On a phone it is a row of
 * tabs across the top; on a desktop a column on the left that stays in view.
 * The counts come from the manuscript tree when it has loaded and from the
 * story's own counts until then, so they are never blank. Writing a scene
 * counts as being in the manuscript, though the page itself is the scene's,
 * which the binder marks. The beat sheet is the fourth part.
 */
export function EditorNav({
  storyId,
  chapters,
  chapterCount,
  wordCount,
  targetWords,
  binder = null,
}: {
  storyId: string;
  chapters: ManuscriptChapter[] | null;
  chapterCount: number;
  wordCount: number;
  targetWords: number | null;
  /** The book's chapters and scenes, between the parts and the counts. */
  binder?: ReactNode;
}) {
  const { pathname } = useLocation();
  const base = `/stories/${storyId}`;
  const words = chapters ? manuscriptWords(chapters) : wordCount;
  const chapterTotal = chapters ? chapters.length : chapterCount;
  const sceneTotal = chapters ? manuscriptScenes(chapters) : null;
  const pages = describePages(words);
  const percent = percentOfTarget(words, targetWords);
  const here = pathname.replace(/\/+$/, '');

  const parts: Array<{ to: string; label: string; icon: IconName; active: boolean; exact?: boolean }> = [
    { to: base, label: copy.nav.overview, icon: 'book', active: here === base },
    {
      to: `${base}/manuscript`,
      label: copy.nav.manuscript,
      icon: 'pen',
      active:
        here === `${base}/manuscript` ||
        here.startsWith(`${base}/write/`) ||
        here.startsWith(`${base}/chapters/`),
      exact: here === `${base}/manuscript`,
    },
    {
      to: `${base}/corkboard`,
      label: copy.nav.corkboard,
      icon: 'corkboard',
      active: here === `${base}/corkboard`,
    },
    { to: `${base}/beats`, label: copy.nav.beats, icon: 'target', active: here === `${base}/beats` },
  ];

  return (
    <div className={styles.rail}>
      <nav className={styles.partsNav} aria-label={copy.nav.label}>
        <ul className={styles.parts}>
          {parts.map((part) => (
            <li key={part.to}>
              <Link
                to={part.to}
                className={part.active ? `${styles.part} ${styles.partActive}` : styles.part}
                aria-current={part.active ? (part.exact === false ? 'true' : 'page') : undefined}
              >
                <Icon name={part.icon} size={18} />
                {part.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {binder}
      <dl className={styles.counts}>
        <dt className="visually-hidden">Size</dt>
        <dd className={styles.count}>{describeChapters(chapterTotal)}</dd>
        {sceneTotal !== null ? (
          <dd className={styles.count}>{`${sceneTotal} ${sceneTotal === 1 ? 'scene' : 'scenes'}`}</dd>
        ) : null}
        <dd className={styles.count}>
          {describeWords(words)}
          {pages ? <span className={styles.pages}> · {pages}</span> : null}
        </dd>
        {targetWords !== null && percent !== null ? (
          <dd className={styles.target}>
            <progress className={styles.progress} value={percent} max={100} aria-label="Progress to target" />
            <span>{`${percent}% ${copy.counts.ofTarget} ${grouped.format(targetWords)} ${copy.counts.targetWord}`}</span>
          </dd>
        ) : (
          <dd className={styles.noTarget}>{copy.counts.noTarget}</dd>
        )}
      </dl>
    </div>
  );
}
