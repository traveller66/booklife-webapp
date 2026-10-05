import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useAccount } from '../components/account-context';
import { Icon } from '../components/Icon';
import { auth as copy } from '../content/site';
import { codeFromHash, lookupInvite, passwordProblem, resetPassword, type InviteInfo } from '../lib/auth';
import { describeError } from '../lib/describe-error';
import { SpentLink } from './JoinPage';
import { NewPasswordField } from './SignInPage';
import styles from './AuthPage.module.css';

type Loaded =
  { state: 'loading' } | { state: 'ready'; invite: InviteInfo } | { state: 'spent'; message: string };

/**
 * /reset#code: a reset link the owner made for someone who forgot their
 * password. A new password, then straight in; every other place they were
 * signed in is signed out. A join link that lands here goes on to /join.
 */
export function ResetPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const code = codeFromHash(location.hash);
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });

  useEffect(() => {
    let cancelled = false;
    if (!code) {
      setLoaded({ state: 'spent', message: copy.reset.noCode });
      return;
    }
    lookupInvite(code)
      .then((invite) => {
        if (cancelled) return;
        if (invite.purpose === 'join') navigate(`/join#${code}`, { replace: true });
        else setLoaded({ state: 'ready', invite });
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoaded({ state: 'spent', message: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [code, navigate]);

  return (
    <article className={`container ${styles.page}`}>
      {loaded.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.reset.checking}
        </p>
      ) : null}
      {loaded.state === 'spent' ? <SpentLink message={loaded.message} /> : null}
      {loaded.state === 'ready' && code ? <ResetForm code={code} invite={loaded.invite} /> : null}
    </article>
  );
}

function ResetForm({ code, invite }: { code: string; invite: InviteInfo }) {
  const { setAccount } = useAccount();
  const navigate = useNavigate();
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
      setAccount(await resetPassword(code, password));
      navigate('/stories', { replace: true });
    } catch (error) {
      setProblem(describeError(error));
      setBusy(false);
    }
  };

  return (
    <>
      <header className={`mist ${styles.head}`}>
        <span className="eyebrow">{copy.eyebrow}</span>
        <h1>{copy.reset.heading}</h1>
        <p className={styles.intro}>
          {copy.reset.forName} <strong>{invite.forName}</strong>. {copy.reset.after}
        </p>
      </header>
      <form className={`card ${styles.form}`} onSubmit={submit} aria-label={copy.reset.heading}>
        <NewPasswordField idPrefix="reset" value={password} onChange={setPassword} />
        {problem ? (
          <p className="alert" role="alert">
            {problem}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          <Icon name="check" size={18} />
          {busy ? copy.reset.working : copy.reset.submit}
        </button>
      </form>
    </>
  );
}
