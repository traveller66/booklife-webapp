import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { flushSync } from 'react-dom';
import { auth as copy } from '../content/site';
import { Icon } from './Icon';
import styles from './PasswordInput.module.css';

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> & {
  id: string;
};

/**
 * A password box with an eye button inside its right edge that shows what
 * was typed. The button's name stays "Show password" and `aria-pressed`
 * says whether it is on, so a screen reader hears one control with a state.
 * Submitting the form hides the password again first, so the browser still
 * finds a password field to offer to save. Spell-checking is off, so a
 * shown password is never sent to a browser's spelling service.
 */
export function PasswordInput(props: PasswordInputProps) {
  const [shown, setShown] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const hide = () => flushSync(() => setShown(false));
    form.addEventListener('submit', hide);
    return () => form.removeEventListener('submit', hide);
  }, []);

  return (
    <div className={styles.box}>
      <input
        {...props}
        ref={input}
        className={`input ${styles.input}`}
        type={shown ? 'text' : 'password'}
        spellCheck={false}
        autoCapitalize="none"
        autoCorrect="off"
      />
      <button
        type="button"
        className={styles.toggle}
        aria-label={copy.fields.showPassword}
        aria-pressed={shown}
        aria-controls={props.id}
        onClick={() => setShown((now) => !now)}
      >
        <Icon name={shown ? 'eyeOff' : 'eye'} size={20} />
      </button>
    </div>
  );
}
