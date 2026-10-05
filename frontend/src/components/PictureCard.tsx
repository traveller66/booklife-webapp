import { Link } from 'react-router';
import { artKinds } from '../content/site';
import { fitInside, pictureSrc, type Picture } from '../lib/art';
import { titleCase } from '../lib/text';
import styles from './PictureCard.module.css';

/**
 * One picture in a gallery: its thumbnail (fetched only when it scrolls
 * near, with its space kept while it loads), its title, its kind, and the
 * story and character it belongs to. The whole card opens the picture; the
 * title names the link, so the thumbnail says only what the description says.
 * A strip that is already about a story (or a character) leaves its name off.
 */
export function PictureCard({
  picture,
  showStory = true,
  showCharacter = true,
}: {
  picture: Picture;
  showStory?: boolean;
  showCharacter?: boolean;
}) {
  const size = fitInside(picture.width, picture.height);
  return (
    <li className={`card ${styles.card}`}>
      <Link to={`/art/${picture.id}`} className={styles.link}>
        <span className={styles.frame}>
          <img
            src={pictureSrc(picture.id, 'thumbnail')}
            alt={picture.altText}
            width={size.width}
            height={size.height}
            loading="lazy"
            decoding="async"
            className={styles.image}
          />
        </span>
        <span className={styles.title}>{titleCase(picture.title)}</span>
      </Link>
      <span className={styles.meta}>
        <span className="pill pill--blue">{artKinds[picture.kind]}</span>
        {showStory && picture.storyTitle ? (
          <span className={styles.story}>{titleCase(picture.storyTitle)}</span>
        ) : null}
        {showCharacter && picture.characterName ? (
          <span className={styles.character}>{picture.characterName}</span>
        ) : null}
      </span>
    </li>
  );
}
