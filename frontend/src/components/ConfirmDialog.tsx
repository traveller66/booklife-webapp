import { useEffect, useId, useRef } from 'react';
import styles from './ConfirmDialog.module.css';
import { Icon } from './Icon';

export interface ConfirmWords {
  heading: string;
  text: string;
  cancel: string;
  confirm: string;
  deleting: string;
}

/**
 * "Delete this for good?" as a native modal dialog. It opens and closes with
 * `open`; Escape counts as cancel. The confirm button is the quiet danger
 * style, and reads `deleting` while the request runs.
 */
export function ConfirmDialog({
  open,
  words,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  words: ConfirmWords;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.hasAttribute('open')) dialog.showModal();
    if (!open && dialog.hasAttribute('open')) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={styles.confirm}
      aria-labelledby={heading}
      onClose={onCancel}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
    >
      <h2 id={heading}>{words.heading}</h2>
      <p>{words.text}</p>
      <div className={styles.actions}>
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
          {words.cancel}
        </button>
        <button type="button" className="btn btn-danger" onClick={onConfirm} disabled={busy}>
          <Icon name="trash" size={18} />
          {busy ? words.deleting : words.confirm}
        </button>
      </div>
    </dialog>
  );
}
