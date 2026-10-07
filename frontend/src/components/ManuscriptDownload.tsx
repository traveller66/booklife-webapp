import { useState } from 'react';
import { editor } from '../content/site';
import { describeError } from '../lib/describe-error';
import { getProse } from '../lib/manuscript';
import { FILE_KINDS, manuscriptFile, manuscriptFileName, type FileFormat } from '../lib/manuscript-file';
import { saveFile } from '../lib/save-file';
import type { Story } from '../lib/stories';
import { Icon } from './Icon';
import styles from './ManuscriptDownload.module.css';

const copy = editor.manuscript.download;

const CHOICES: Array<{ format: FileFormat; label: string }> = [
  { format: 'txt', label: copy.text },
  { format: 'md', label: copy.markdown },
];

/**
 * The whole book as one file the writer keeps. A button asks the API for
 * the prose as it is saved now, the file is made on the page, and the
 * browser saves it with the writer's other downloads; nothing else is sent
 * anywhere. Says what it made, or why it could not.
 */
export function ManuscriptDownload({ story }: { story: Pick<Story, 'id' | 'title'> }) {
  const [busy, setBusy] = useState<FileFormat | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const download = async (format: FileFormat) => {
    setBusy(format);
    setMade(null);
    setProblem(null);
    try {
      const chapters = await getProse(story.id);
      const name = manuscriptFileName(story.title, format);
      saveFile(name, FILE_KINDS[format].type, manuscriptFile(format, story.title, chapters));
      setMade(name);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className={`card ${styles.download}`} aria-labelledby="download-heading">
      <h3 id="download-heading">{copy.heading}</h3>
      <p className={styles.intro}>{copy.intro}</p>
      <div className={styles.choices}>
        {CHOICES.map(({ format, label }) => (
          <button
            key={format}
            type="button"
            className="btn btn-secondary"
            disabled={busy !== null}
            onClick={() => void download(format)}
          >
            <Icon name="download" size={18} />
            {busy === format ? copy.preparing : label}
          </button>
        ))}
      </div>
      <p className={styles.status} role="status">
        {made ? `“${made}” ${copy.made}` : ''}
      </p>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
    </section>
  );
}
