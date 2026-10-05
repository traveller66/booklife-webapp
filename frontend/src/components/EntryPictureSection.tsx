import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { art, artKinds } from '../content/site';
import { altOf, listPictures, pictureSrc, type Picture } from '../lib/art';
import { describeError } from '../lib/describe-error';
import { titleCase } from '../lib/text';
import { updateEntry, type Entry } from '../lib/world-entries';
import { Icon } from './Icon';
import styles from './EntryPictureSection.module.css';

const copy = art.entryPicture;

/** Maps first, since a map is what an entry most often shows; then by title. */
function byUse(a: Picture, b: Picture): number {
  return Number(b.kind === 'map') - Number(a.kind === 'map') || a.title.localeCompare(b.title);
}

/**
 * The picture a world entry shows: the picture itself, and a choice of any
 * picture in Art Grab (maps first) to show instead, or none. The choice is
 * saved on its own, apart from the entry's words.
 */
export function EntryPictureSection({ entry, onSaved }: { entry: Entry; onSaved: (entry: Entry) => void }) {
  const [pictures, setPictures] = useState<Picture[] | null>(null);
  const [choice, setChoice] = useState(entry.artAssetId ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listPictures()
      .then(({ pictures: list }) => {
        if (!cancelled) setPictures([...list].sort(byUse));
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setPictures([]);
          setProblem(describeError(error));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => setChoice(entry.artAssetId ?? ''), [entry.artAssetId]);

  const shown = entry.artAssetId ? (pictures?.find((p) => p.id === entry.artAssetId) ?? null) : null;

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    setMessage(null);
    try {
      onSaved(await updateEntry(entry.id, { artAssetId: choice || null }));
      setMessage(copy.saved);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.section} aria-labelledby="entry-picture-heading">
      <header className="mist">
        <h2 id="entry-picture-heading">{copy.heading}</h2>
        <p className={styles.intro}>{copy.intro}</p>
      </header>
      <div className={`card ${styles.card}`}>
        {entry.artAssetId ? (
          <figure className={styles.figure}>
            <img
              src={pictureSrc(entry.artAssetId)}
              alt={shown ? altOf(shown) : titleCase(entry.name)}
              width={shown?.width}
              height={shown?.height}
              className={styles.image}
            />
            <figcaption>
              <Link to={`/art/${entry.artAssetId}`}>{shown ? titleCase(shown.title) : copy.open}</Link>
            </figcaption>
          </figure>
        ) : null}
        {pictures !== null && pictures.length === 0 && !problem ? (
          <p className={styles.quiet}>
            {copy.empty} <Link to="/art#add-picture">{copy.add}</Link>
          </p>
        ) : null}
        {pictures !== null && pictures.length > 0 ? (
          <form className={styles.form} onSubmit={save} aria-label={copy.heading}>
            <div className={`field ${styles.field}`}>
              <label htmlFor="entry-picture">{copy.label}</label>
              <select
                id="entry-picture"
                className="input"
                value={choice}
                onChange={(event) => {
                  setChoice(event.target.value);
                  setMessage(null);
                }}
              >
                <option value="">{copy.none}</option>
                {pictures.map((picture) => (
                  <option key={picture.id} value={picture.id}>
                    {titleCase(picture.title)} ({artKinds[picture.kind]})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="btn btn-secondary"
              disabled={busy || choice === (entry.artAssetId ?? '')}
            >
              <Icon name="check" size={18} />
              {busy ? copy.saving : copy.save}
            </button>
          </form>
        ) : null}
        {problem ? (
          <p className="alert" role="alert">
            {problem}
          </p>
        ) : null}
        <p className={styles.message} role="status">
          {message ?? ''}
        </p>
      </div>
    </section>
  );
}
