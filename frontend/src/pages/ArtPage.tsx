import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { BackendNotice } from '../components/BackendNotice';
import { Icon } from '../components/Icon';
import { PictureBook } from '../components/PictureBook';
import { PictureCard } from '../components/PictureCard';
import { art as copy, artKinds, findTool, site } from '../content/site';
import { isUnreachable } from '../lib/api';
import {
  ACCEPTED_TYPES,
  ALT_TEXT_MAX,
  ART_KINDS,
  ART_TITLE_MAX,
  fileProblem,
  formatBytes,
  isArtKind,
  listPictures,
  uploadPicture,
  type ArtKind,
  type Picture,
} from '../lib/art';
import { listCharacters, type Character } from '../lib/characters';
import { describeError } from '../lib/describe-error';
import { listStories, type Story } from '../lib/stories';
import { titleCase } from '../lib/text';
import styles from './ArtPage.module.css';

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; pictures: Picture[]; more: boolean }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/**
 * Art Grab: a form to add a picture, the writer's pictures filtered by kind
 * and story (both kept in the address, so Back and a bookmark work), and,
 * when a story is chosen, its picture book's pages in order. A picture's
 * own page is /art/:id. `?story=` and `?character=` also fill in the form,
 * so a story's overview and a character's profile can send the writer here
 * to add one.
 */
export function ArtPage() {
  const tool = findTool('art');
  const [params, setParams] = useSearchParams();
  const storyId = params.get('story') ?? '';
  const characterId = params.get('character') ?? '';
  const kindParam = params.get('kind') ?? '';
  const kind: ArtKind | '' = isArtKind(kindParam) ? kindParam : '';
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [stories, setStories] = useState<Story[]>([]);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    listPictures({ storyId: storyId || undefined, kind: kind || undefined })
      .then(({ pictures, more }) => {
        if (!cancelled) setLoaded({ state: 'ready', pictures, more });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (isUnreachable(error)) setLoaded({ state: 'unreachable' });
        else setLoaded({ state: 'failed', message: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [storyId, kind, attempt]);

  // The shelf is a helper: when it cannot load, the page still works without it.
  useEffect(() => {
    let cancelled = false;
    listStories()
      .then((list) => {
        if (!cancelled) setStories(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  /** Changes one filter in the address, keeping the other; a new filter lets go of the character. */
  const filter = (key: 'story' | 'kind', value: string) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value);
      else next.delete(key);
      next.delete('character');
      return next;
    });

  const filtered = storyId !== '' || kind !== '';

  return (
    <article className={`container ${styles.page}`}>
      <Link to="/#tools" className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        {copy.list.back}
      </Link>

      <header className={`mist ${styles.head}`}>
        <span className={styles.icon}>
          <Icon name={tool?.icon ?? 'palette'} size={34} />
        </span>
        <div>
          <span className="eyebrow">{copy.eyebrow}</span>
          <h1>{copy.list.heading}</h1>
          <p className={styles.intro}>{copy.list.intro}</p>
        </div>
      </header>

      <UploadForm
        stories={stories}
        defaultStoryId={storyId}
        defaultCharacterId={characterId}
        disabled={loaded.state === 'unreachable'}
        onAdded={retry}
      />

      {storyId && loaded.state === 'ready' ? (
        <PictureBook storyId={storyId} reload={attempt} onChanged={retry} />
      ) : null}

      <section className={styles.gallery} aria-labelledby="pictures-heading">
        <h2 id="pictures-heading" className="visually-hidden">
          {copy.list.heading}
        </h2>
        <div className={`mist ${styles.filters}`}>
          <span className={styles.filtersLabel} id="kind-filter-label">
            {copy.list.kindsLabel}
          </span>
          <ul aria-labelledby="kind-filter-label" className={styles.chips}>
            {(['', ...ART_KINDS] as const).map((k) => (
              <li key={k || 'every'}>
                <button
                  type="button"
                  className={k === kind ? `${styles.chip} ${styles.chipOn}` : styles.chip}
                  aria-pressed={k === kind}
                  onClick={() => filter('kind', k)}
                >
                  {k ? artKinds[k] : copy.list.everyKind}
                </button>
              </li>
            ))}
          </ul>
          <div className={`field ${styles.storyFilter}`}>
            <label htmlFor="art-story-filter">{copy.list.storyLabel}</label>
            <select
              id="art-story-filter"
              className="input"
              value={storyId}
              onChange={(event) => filter('story', event.target.value)}
            >
              <option value="">{copy.list.everyStory}</option>
              {storyId && !stories.some((s) => s.id === storyId) ? <option value={storyId}>…</option> : null}
              {stories.map((story) => (
                <option key={story.id} value={story.id}>
                  {titleCase(story.title)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loaded.state === 'loading' ? (
          <p className={`mist ${styles.quiet}`} role="status">
            {copy.list.loading}
          </p>
        ) : null}
        {loaded.state === 'unreachable' ? <BackendNotice onRetry={retry} autoRetry={attempt === 0} /> : null}
        {loaded.state === 'failed' ? (
          <p className="alert" role="alert">
            {loaded.message}
          </p>
        ) : null}
        {loaded.state === 'ready' && loaded.pictures.length === 0 ? (
          <p className={`mist ${styles.quiet}`}>{filtered ? copy.list.noMatch : copy.list.empty}</p>
        ) : null}
        {loaded.state === 'ready' && loaded.pictures.length > 0 ? (
          <ul className={styles.grid}>
            {loaded.pictures.map((picture) => (
              <PictureCard key={picture.id} picture={picture} />
            ))}
          </ul>
        ) : null}
        {loaded.state === 'ready' && loaded.more ? (
          <p className={`mist ${styles.quiet}`}>{copy.list.more}</p>
        ) : null}
      </section>

      <p className={`mist ${styles.promise}`}>{site.promise}</p>
    </article>
  );
}

function UploadForm({
  stories,
  defaultStoryId,
  defaultCharacterId,
  disabled,
  onAdded,
}: {
  stories: Story[];
  defaultStoryId: string;
  defaultCharacterId: string;
  disabled: boolean;
  onAdded: () => void;
}) {
  const text = copy.upload;
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState('');
  const [altText, setAltText] = useState('');
  const [kind, setKind] = useState<ArtKind>(defaultCharacterId ? 'character' : 'other');
  const [storyId, setStoryId] = useState(defaultStoryId);
  const [characterId, setCharacterId] = useState(defaultCharacterId);
  const [cast, setCast] = useState<Character[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [added, setAdded] = useState(false);

  // Filtering by a story, or arriving from one, makes it the story a new picture is kept with.
  useEffect(() => setStoryId(defaultStoryId), [defaultStoryId]);
  useEffect(() => setCharacterId(defaultCharacterId), [defaultCharacterId]);

  // The chosen story's cast, for the character a picture shows.
  useEffect(() => {
    let cancelled = false;
    if (!storyId) {
      setCast([]);
      return;
    }
    listCharacters(storyId)
      .then((list) => {
        if (!cancelled) setCast(list);
      })
      .catch(() => {
        if (!cancelled) setCast([]);
      });
    return () => {
      cancelled = true;
    };
  }, [storyId]);

  // What the writer chose, shown before it is sent. The address lives only in this page.
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const choose = (chosen: File | undefined) => {
    setAdded(false);
    if (!chosen) {
      setFile(null);
      return;
    }
    const trouble = fileProblem(chosen);
    setProblem(trouble);
    setFile(trouble ? null : chosen);
    if (trouble && input.current) input.current.value = '';
  };

  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAdded(false);
    if (!file) {
      setProblem(text.needsFile);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await uploadPicture({
        file,
        title,
        altText,
        kind,
        storyId: storyId || null,
        characterId: cast.some((c) => c.id === characterId) ? characterId : null,
      });
      setFile(null);
      if (input.current) input.current.value = '';
      setTitle('');
      setAltText('');
      setAdded(true);
      onAdded();
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      id="add-picture"
      className={`card ${styles.form}`}
      onSubmit={submit}
      aria-labelledby="add-picture-heading"
      noValidate
    >
      <h2 id="add-picture-heading">{text.heading}</h2>
      <div
        className={dragging ? `${styles.drop} ${styles.dropping}` : styles.drop}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
        data-testid="drop-zone"
      >
        <div className="field">
          <label htmlFor="picture-file">{text.fileLabel}</label>
          <input
            ref={input}
            id="picture-file"
            className={`input ${styles.file}`}
            type="file"
            accept={ACCEPTED_TYPES.join(',')}
            aria-describedby="picture-file-hint"
            aria-invalid={problem === text.needsFile ? true : undefined}
            onChange={(event) => choose(event.target.files?.[0])}
          />
          <span id="picture-file-hint" className="hint">
            {text.fileHint} {text.drop}
          </span>
        </div>
        {file && preview ? (
          <figure className={styles.preview}>
            <img src={preview} alt={text.preview} className={styles.previewImage} />
            <figcaption>
              {text.chosen}: <strong>{file.name}</strong> ({formatBytes(file.size)})
            </figcaption>
          </figure>
        ) : null}
      </div>

      <div className={styles.row}>
        <div className="field">
          <label htmlFor="picture-title">{text.titleLabel}</label>
          <input
            id="picture-title"
            className="input"
            type="text"
            value={title}
            maxLength={ART_TITLE_MAX}
            autoComplete="off"
            aria-describedby="picture-title-hint"
            onChange={(event) => setTitle(event.target.value)}
          />
          <span id="picture-title-hint" className="hint">
            {text.titleHint}
          </span>
        </div>
        <div className="field">
          <label htmlFor="picture-kind">{text.kindLabel}</label>
          <select
            id="picture-kind"
            className="input"
            value={kind}
            onChange={(event) => setKind(event.target.value as ArtKind)}
          >
            {ART_KINDS.map((k) => (
              <option key={k} value={k}>
                {artKinds[k]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="picture-alt">{text.altLabel}</label>
        <textarea
          id="picture-alt"
          className={`input ${styles.alt}`}
          value={altText}
          maxLength={ALT_TEXT_MAX}
          aria-describedby="picture-alt-hint"
          onChange={(event) => setAltText(event.target.value)}
        />
        <span id="picture-alt-hint" className="hint">
          {text.altHint}
        </span>
      </div>
      <div className={styles.row}>
        <div className="field">
          <label htmlFor="picture-story">{text.storyLabel}</label>
          <select
            id="picture-story"
            className="input"
            value={storyId}
            onChange={(event) => {
              setStoryId(event.target.value);
              setCharacterId('');
            }}
          >
            <option value="">{text.noStory}</option>
            {storyId && !stories.some((s) => s.id === storyId) ? <option value={storyId}>…</option> : null}
            {stories.map((story) => (
              <option key={story.id} value={story.id}>
                {titleCase(story.title)}
              </option>
            ))}
          </select>
        </div>
        {storyId && cast.length > 0 ? (
          <div className="field">
            <label htmlFor="picture-character">{text.characterLabel}</label>
            <select
              id="picture-character"
              className="input"
              value={cast.some((c) => c.id === characterId) ? characterId : ''}
              onChange={(event) => setCharacterId(event.target.value)}
            >
              <option value="">{text.noCharacter}</option>
              {cast.map((character) => (
                <option key={character.id} value={character.id}>
                  {character.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <div className={styles.actions}>
        <button type="submit" className="btn btn-primary" disabled={busy || disabled}>
          <Icon name="plus" size={18} />
          {busy ? text.saving : text.submit}
        </button>
        <p className={styles.added} role="status">
          {added ? text.added : ''}
        </p>
      </div>
    </form>
  );
}
