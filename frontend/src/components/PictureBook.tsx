import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { art } from '../content/site';
import { fitInside, listPictures, pictureSrc, reorderPages, type Picture } from '../lib/art';
import { describeError } from '../lib/describe-error';
import { moveItem } from '../lib/manuscript';
import { titleCase } from '../lib/text';
import { Icon } from './Icon';
import styles from './PictureBook.module.css';

const copy = art.book;

/**
 * The pages of one story's picture book, in reading order, each moved with
 * an arrow as chapters are. The new order shows at once and is sent as a
 * whole; if the server refuses it, the order as it was comes back. Shows
 * nothing until the story has a page. `reload` changes when a picture was
 * added, so a new page joins the book.
 */
export function PictureBook({
  storyId,
  reload,
  onChanged,
}: {
  storyId: string;
  reload: number;
  onChanged: () => void;
}) {
  const [pages, setPages] = useState<Picture[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listPictures({ storyId, kind: 'page' })
      .then(({ pictures }) => {
        if (!cancelled) setPages([...pictures].sort((a, b) => (a.pagePosition ?? 0) - (b.pagePosition ?? 0)));
      })
      .catch(() => {
        if (!cancelled) setPages([]);
      });
    return () => {
      cancelled = true;
    };
  }, [storyId, reload]);

  if (pages.length === 0) return null;

  const move = async (index: number, delta: -1 | 1) => {
    const before = pages;
    const after = moveItem(pages, index, delta);
    setPages(after);
    setBusy(true);
    setProblem(null);
    try {
      setPages(
        await reorderPages(
          storyId,
          after.map((page) => page.id),
        ),
      );
      onChanged();
    } catch (error) {
      setPages(before);
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.book} aria-labelledby="picture-book-heading">
      <header className="mist">
        <h2 id="picture-book-heading">{copy.heading}</h2>
        <p className={styles.intro}>{copy.intro}</p>
      </header>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <ol className={styles.pages}>
        {pages.map((page, index) => {
          const size = fitInside(page.width, page.height, 96);
          const name = titleCase(page.title);
          return (
            <li key={page.id} className={`card ${styles.page}`}>
              <img
                src={pictureSrc(page.id, 'thumbnail')}
                alt={page.altText}
                width={size.width}
                height={size.height}
                loading="lazy"
                decoding="async"
                className={styles.thumb}
              />
              <span className={styles.label}>
                <span className={styles.number}>
                  {copy.page} {index + 1}
                </span>
                <Link to={`/art/${page.id}`} className={styles.link}>
                  {name}
                </Link>
              </span>
              <span className={styles.moves}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy || index === 0}
                  aria-label={`${copy.moveUp}: ${name}`}
                  onClick={() => void move(index, -1)}
                >
                  <Icon name="arrowUp" size={18} />
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy || index === pages.length - 1}
                  aria-label={`${copy.moveDown}: ${name}`}
                  onClick={() => void move(index, 1)}
                >
                  <Icon name="arrowDown" size={18} />
                </button>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
