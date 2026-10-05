import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { useAccount } from '../components/account-context';
import { Icon } from '../components/Icon';
import { auth as copy } from '../content/site';
import {
  nextPath,
  passwordProblem,
  PASSWORD_MAX,
  register,
  signIn,
  DISPLAY_NAME_MAX,
  EMAIL_MAX,
} from '../lib/auth';
import { describeError } from '../lib/describe-error';
import styles from './AuthPage.module.css';

/**
 * /sign-in?next=…: email and password, then back to the page the writer
 * was sent away from (only ever one of this site's own). On a workshop
 * nobody has claimed yet, it offers to set it up instead: the first account
 * owns the workshop and the stories already in it. Someone already signed
 * in goes straight on.
 */
export function SignInPage() {
  const { status, ownerExists } = useAccount();
  const [params] = useSearchParams();
  const next = nextPath(params.get('next'));

  if (status === 'signed-in') return <Navigate to={next} replace />;

  return (
    <article className={`container ${styles.page}`}>
      {status === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.signIn.checking}
        </p>
      ) : ownerExists || status === 'unreachable' ? (
        <SignInForm next={next} />
      ) : (
        <SetUpForm next={next} />
      )}
    </article>
  );
}

function SignInForm({ next }: { next: string }) {
  const { setAccount } = useAccount();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      setAccount(await signIn(email, password));
      navigate(next, { replace: true });
    } catch (error) {
      setProblem(describeError(error));
      setBusy(false);
    }
  };

  return (
    <>
      <header className={`mist ${styles.head}`}>
        <span className="eyebrow">{copy.eyebrow}</span>
        <h1>{copy.signIn.heading}</h1>
        <p className={styles.intro}>{copy.signIn.intro}</p>
      </header>
      <form className={`card ${styles.form}`} onSubmit={submit} aria-label={copy.signIn.heading}>
        <div className="field">
          <label htmlFor="sign-in-email">{copy.fields.email}</label>
          <input
            id="sign-in-email"
            className="input"
            type="email"
            value={email}
            maxLength={EMAIL_MAX}
            autoComplete="email"
            required
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="sign-in-password">{copy.fields.password}</label>
          <input
            id="sign-in-password"
            className="input"
            type="password"
            value={password}
            maxLength={PASSWORD_MAX}
            autoComplete="current-password"
            required
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        {problem ? (
          <p className="alert" role="alert">
            {problem}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          <Icon name="arrowRight" size={18} />
          {busy ? copy.signIn.working : copy.signIn.submit}
        </button>
        <p className={styles.note}>{copy.signIn.invited}</p>
        <p className={styles.note}>{copy.signIn.forgotten}</p>
      </form>
    </>
  );
}

function SetUpForm({ next }: { next: string }) {
  const { setAccount } = useAccount();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const tooWeak = passwordProblem(password);
    if (tooWeak) {
      setProblem(tooWeak);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      setAccount(await register({ displayName, email, password }));
      navigate(next, { replace: true });
    } catch (error) {
      setProblem(describeError(error));
      setBusy(false);
    }
  };

  return (
    <>
      <header className={`mist ${styles.head}`}>
        <span className="eyebrow">{copy.eyebrow}</span>
        <h1>{copy.setUp.heading}</h1>
        <p className={styles.intro}>{copy.setUp.intro}</p>
      </header>
      <form className={`card ${styles.form}`} onSubmit={submit} aria-label={copy.setUp.heading}>
        <NewAccountFields
          idPrefix="set-up"
          displayName={displayName}
          email={email}
          password={password}
          onDisplayName={setDisplayName}
          onEmail={setEmail}
          onPassword={setPassword}
        />
        {problem ? (
          <p className="alert" role="alert">
            {problem}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          <Icon name="check" size={18} />
          {busy ? copy.setUp.working : copy.setUp.submit}
        </button>
      </form>
    </>
  );
}

/** Name, email and a new password: the same three fields for setting up and for joining. */
export function NewAccountFields({
  idPrefix,
  displayName,
  email,
  password,
  onDisplayName,
  onEmail,
  onPassword,
}: {
  idPrefix: string;
  displayName: string;
  email: string;
  password: string;
  onDisplayName: (value: string) => void;
  onEmail: (value: string) => void;
  onPassword: (value: string) => void;
}) {
  return (
    <>
      <div className="field">
        <label htmlFor={`${idPrefix}-name`}>{copy.fields.displayName}</label>
        <input
          id={`${idPrefix}-name`}
          className="input"
          type="text"
          value={displayName}
          maxLength={DISPLAY_NAME_MAX}
          autoComplete="given-name"
          required
          aria-describedby={`${idPrefix}-name-hint`}
          onChange={(event) => onDisplayName(event.target.value)}
        />
        <span id={`${idPrefix}-name-hint`} className="hint">
          {copy.fields.displayNameHint}
        </span>
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-email`}>{copy.fields.email}</label>
        <input
          id={`${idPrefix}-email`}
          className="input"
          type="email"
          value={email}
          maxLength={EMAIL_MAX}
          autoComplete="email"
          required
          onChange={(event) => onEmail(event.target.value)}
        />
      </div>
      <NewPasswordField idPrefix={idPrefix} value={password} onChange={onPassword} />
    </>
  );
}

export function NewPasswordField({
  idPrefix,
  value,
  onChange,
}: {
  idPrefix: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <label htmlFor={`${idPrefix}-password`}>{copy.fields.newPassword}</label>
      <input
        id={`${idPrefix}-password`}
        className="input"
        type="password"
        value={value}
        maxLength={PASSWORD_MAX}
        autoComplete="new-password"
        required
        aria-describedby={`${idPrefix}-password-hint`}
        onChange={(event) => onChange(event.target.value)}
      />
      <span id={`${idPrefix}-password-hint`} className="hint">
        {copy.fields.passwordHint}
      </span>
    </div>
  );
}
