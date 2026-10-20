import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { notebook } from '../content/site';
import { describeError } from '../lib/describe-error';
import {
  createNote,
  parseTags,
  storyIdFromPath,
  tagsProblem,
  NOTE_ADDED,
  NOTE_BODY_MAX,
  type Note,
} from '../lib/notes';
import { Icon } from './Icon';
import styles from './JotButton.module.css';

const copy = notebook.jot;

/**
 * Jot, in the header of every page: a button that opens a small dialog to
 * catch a thought before it flutters off. Inside a story (any address under
 * /stories/:id) the note is tied to that story unless the writer says not.
 * Saving keeps the dialog open with a link to the new note, so a second
 * thought can follow the first.
 */
export function JotButton() {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const heading = useId();
  const location = useLocation();
  const storyId = storyIdFromPath(location.pathname);
  const [body, setBody] = useState('');
  const [tags, setTags] = useState('');
  const [tie, setTie] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<Note | null>(null);

  // A new page closes Jot, as it closes the menu.
  useEffect(() => {
    dialog.current?.close();
  }, [location.pathname]);

  const open = () => {
    setProblem(null);
    setSaved(null);
    setTie(true);
    dialog.current?.showModal();
    field.current?.focus();
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaved(null);
    if (!/\S/.test(body)) {
      setProblem(notebook.newNote.needsWords);
      return;
    }
    const tagTrouble = tagsProblem(tags);
    if (tagTrouble) {
      setProblem(tagTrouble);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const note = await createNote({
        body,
        tags: parseTags(tags),
        storyId: storyId && tie ? storyId : null,
      });
      setBody('');
      setTags('');
      setSaved(note);
      window.dispatchEvent(new Event(NOTE_ADDED));
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className={styles.button} onClick={open} aria-haspopup="dialog">
        <Icon name="pen" size={20} />
        <span>{copy.button}</span>
      </button>

      {/* As with the menu sheet: a tap on the dimmed backdrop closes it; Escape and Close do for the keyboard. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby={heading}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <form className={styles.form} onSubmit={submit} noValidate>
          <div className={styles.head}>
            <h2 id={heading}>{copy.heading}</h2>
            <button
              type="button"
              className={styles.close}
              aria-label={copy.close}
              onClick={() => dialog.current?.close()}
            >
              <Icon name="close" size={22} />
            </button>
          </div>
          <div className="field">
            <label htmlFor="jot-body">{copy.bodyLabel}</label>
            <textarea
              id="jot-body"
              ref={field}
              className={`input ${styles.body}`}
              value={body}
              maxLength={NOTE_BODY_MAX}
              aria-invalid={problem === notebook.newNote.needsWords ? true : undefined}
              onChange={(event) => {
                setBody(event.target.value);
                setSaved(null);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="jot-tags">{copy.tagsLabel}</label>
            <input
              id="jot-tags"
              className="input"
              type="text"
              value={tags}
              autoComplete="off"
              aria-describedby="jot-tags-hint"
              onChange={(event) => setTags(event.target.value)}
            />
            <span id="jot-tags-hint" className="hint">
              {copy.tagsHint}
            </span>
          </div>
          {storyId ? (
            <label className={styles.tie}>
              <input type="checkbox" checked={tie} onChange={(event) => setTie(event.target.checked)} />
              {copy.tieToStory}
            </label>
          ) : null}
          {problem ? (
            <p className="alert" role="alert">
              {problem}
            </p>
          ) : null}
          <div className={styles.actions}>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Icon name="check" size={18} />
              {busy ? copy.saving : copy.submit}
            </button>
            <p className={styles.saved} role="status">
              {saved ? (
                <>
                  {copy.saved} <Link to={`/notebook/${saved.id}`}>{copy.open}</Link>
                </>
              ) : null}
            </p>
          </div>
        </form>
      </dialog>
    </>
  );
}
