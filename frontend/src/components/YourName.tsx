import { useState, type FormEvent } from 'react';
import { stories } from '../content/site';
import { DISPLAY_NAME_MAX, isDefaultName, updateAccount } from '../lib/account';
import { describeError } from '../lib/describe-error';
import { useAccount } from './account-context';
import { Icon } from './Icon';
import styles from './YourName.module.css';

const copy = stories.you;

/**
 * "Your name", on the shelf: the name the shelf is called by. Shown as a
 * line with a button until pressed, then as a small form. Saving tells the
 * account provider, so every "My Stories" on the site changes at once.
 */
export function YourName() {
  const { account, setAccount } = useAccount();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  if (!account) return null;
  const named = !isDefaultName(account.displayName);

  const open = () => {
    setName(named ? account.displayName : '');
    setProblem(null);
    setNote(null);
    setEditing(true);
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setProblem(copy.needed);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const saved = await updateAccount(trimmed);
      setAccount(saved);
      setEditing(false);
      setNote(copy.saved);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  if (!editing) {
    return (
      <p className={`mist ${styles.line}`}>
        <span>{named ? `${copy.writingAs} ${account.displayName}.` : copy.unnamed}</span>
        <button type="button" className={styles.change} onClick={open}>
          <Icon name="pen" size={16} />
          {named ? copy.change : copy.set}
        </button>
        {note ? (
          <span className={styles.note} role="status">
            {note}
          </span>
        ) : null}
      </p>
    );
  }

  return (
    <form className={`card ${styles.form}`} onSubmit={save} noValidate aria-label={copy.formLabel}>
      <div className="field">
        <label htmlFor="your-name">{copy.label}</label>
        <input
          id="your-name"
          className="input"
          type="text"
          value={name}
          maxLength={DISPLAY_NAME_MAX}
          autoComplete="name"
          aria-describedby="your-name-hint"
          aria-invalid={problem ? true : undefined}
          onChange={(event) => setName(event.target.value)}
        />
        <span id="your-name-hint" className="hint">
          {copy.hint}
        </span>
      </div>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <div className={styles.actions}>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          <Icon name="check" size={18} />
          {busy ? copy.saving : copy.save}
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setEditing(false)}>
          {copy.cancel}
        </button>
      </div>
    </form>
  );
}
