import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAccount } from '../components/account-context';
import { Icon } from '../components/Icon';
import { auth as copy } from '../content/site';
import { codeFromHash, lookupInvite, passwordProblem, register, type InviteInfo } from '../lib/auth';
import { describeError } from '../lib/describe-error';
import { NewAccountFields } from './SignInPage';
import styles from './AuthPage.module.css';

type Loaded =
  { state: 'loading' } | { state: 'ready'; invite: InviteInfo } | { state: 'spent'; message: string };

/**
 * /join#code: an invite link from the workshop's owner. The code rides
 * after the '#', so it never reaches a server's logs; this page reads it,
 * asks what it is for, and makes the new account with it. A reset link
 * that lands here goes on to /reset.
 */
export function JoinPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const code = codeFromHash(location.hash);
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });

  useEffect(() => {
    let cancelled = false;
    if (!code) {
      setLoaded({ state: 'spent', message: copy.join.noCode });
      return;
    }
    lookupInvite(code)
      .then((invite) => {
        if (cancelled) return;
        if (invite.purpose === 'reset') navigate(`/reset#${code}`, { replace: true });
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
          {copy.join.checking}
        </p>
      ) : null}
      {loaded.state === 'spent' ? <SpentLink message={loaded.message} /> : null}
      {loaded.state === 'ready' && code ? <JoinForm code={code} invite={loaded.invite} /> : null}
    </article>
  );
}

function JoinForm({ code, invite }: { code: string; invite: InviteInfo }) {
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
      setAccount(await register({ displayName, email, password, code }));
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
        <h1>{copy.join.heading}</h1>
        <p className={styles.intro}>
          <strong>{invite.fromName}</strong> {copy.join.invitedBy}
        </p>
      </header>
      <form className={`card ${styles.form}`} onSubmit={submit} aria-label={copy.join.heading}>
        <NewAccountFields
          idPrefix="join"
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
          {busy ? copy.join.working : copy.join.submit}
        </button>
      </form>
    </>
  );
}

/** A link that is used, out of date, made up, or cut short: what it says, and the way to sign in. */
export function SpentLink({ message }: { message: string }) {
  return (
    <section className={`mist ${styles.spent}`} aria-labelledby="spent-heading">
      <span className="eyebrow">{copy.eyebrow}</span>
      <h1 id="spent-heading">{copy.spent.heading}</h1>
      <p className={styles.intro}>{message}</p>
      <Link to="/sign-in" className="btn btn-primary">
        <Icon name="arrowRight" size={18} />
        {copy.spent.signIn}
      </Link>
    </section>
  );
}
