import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAccount } from '../components/account-context';
import { BackendNotice } from '../components/BackendNotice';
import { Icon } from '../components/Icon';
import { auth } from '../content/site';
import { ApiError, isUnreachable } from '../lib/api';
import {
  cancelInvite,
  getFamily,
  inviteLink,
  inviteToJoin,
  makeResetLink,
  megabytes,
  NOTE_MAX,
  type Family,
  type PendingInvite,
} from '../lib/auth';
import { describeError } from '../lib/describe-error';
import { timeAgo } from '../lib/time';
import styles from './FamilyPage.module.css';

const copy = auth.family;

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; family: Family }
  | { state: 'not-owner' }
  | { state: 'unreachable' }
  | { state: 'failed'; message: string };

/** A link just made: shown once, here, to copy and send. */
interface MadeLink {
  purpose: 'join' | 'reset';
  url: string;
}

/** "Mon 12 Oct", as the waiting links say when they run out. */
function dayOf(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

/**
 * /family: the owner's page. Who can sign in (and a reset link for anyone
 * who forgot their password), a new invite link to send by hand, the links
 * still waiting, and how much of the free database everyone's work uses.
 * Anyone else signed in is told it is the owner's.
 */
export function FamilyPage() {
  const { account } = useAccount();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [made, setMade] = useState<MadeLink | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    getFamily()
      .then((family) => {
        if (!cancelled) setLoaded({ state: 'ready', family });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (isUnreachable(error)) setLoaded({ state: 'unreachable' });
        else if (error instanceof ApiError && error.status === 403) setLoaded({ state: 'not-owner' });
        else setLoaded({ state: 'failed', message: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const show = (purpose: 'join' | 'reset', code: string) => {
    setMade({ purpose, url: inviteLink(window.location.origin, purpose, code) });
    reload();
  };

  const resetFor = async (accountId: string) => {
    setProblem(null);
    try {
      show('reset', (await makeResetLink(accountId)).code);
    } catch (error) {
      setProblem(describeError(error));
    }
  };

  const cancel = async (invite: PendingInvite) => {
    setProblem(null);
    try {
      await cancelInvite(invite.id);
      reload();
    } catch (error) {
      setProblem(describeError(error));
    }
  };

  return (
    <article className={`container ${styles.page}`}>
      <Link to="/stories" className={`mist ${styles.back}`}>
        <Icon name="arrowLeft" size={18} />
        {copy.back}
      </Link>
      <header className={`mist ${styles.head}`}>
        <span className="eyebrow">{auth.eyebrow}</span>
        <h1>{copy.heading}</h1>
        <p className={styles.intro}>{copy.intro}</p>
      </header>

      {loaded.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.loading}
        </p>
      ) : null}
      {loaded.state === 'unreachable' ? <BackendNotice onRetry={reload} autoRetry={attempt === 0} /> : null}
      {loaded.state === 'not-owner' ? <p className={`mist ${styles.quiet}`}>{copy.notOwner}</p> : null}
      {loaded.state === 'failed' ? (
        <p className="alert" role="alert">
          {loaded.message}
        </p>
      ) : null}

      {loaded.state === 'ready' ? (
        <>
          <InviteForm onMade={(code) => show('join', code)} />
          {made ? <LinkToSend made={made} /> : null}
          {problem ? (
            <p className="alert" role="alert">
              {problem}
            </p>
          ) : null}

          <section className={styles.section} aria-labelledby="members-heading">
            <h2 id="members-heading" className="mist">
              {copy.membersHeading}
            </h2>
            <ul className={styles.list}>
              {loaded.family.members.map((member) => (
                <li key={member.id} className={`card ${styles.member}`}>
                  <div className={styles.who}>
                    <span className={styles.name}>
                      {member.displayName}
                      {member.id === account?.id ? <span className={styles.you}> ({copy.you})</span> : null}
                    </span>
                    {member.isOwner ? <span className="pill pill--blue">{copy.owner}</span> : null}
                    <span className={styles.email}>{member.email}</span>
                    <span className={styles.meta}>
                      {copy.joined} {timeAgo(member.joinedAt)} ·{' '}
                      {member.lastSignedInAt
                        ? `${copy.lastSeen} ${timeAgo(member.lastSignedInAt)}`
                        : copy.never}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    aria-label={`${copy.resetLink} for ${member.displayName}`}
                    onClick={() => void resetFor(member.id)}
                  >
                    <Icon name="pen" size={18} />
                    {copy.resetLink}
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className={styles.section} aria-labelledby="waiting-heading">
            <h2 id="waiting-heading" className="mist">
              {copy.waitingHeading}
            </h2>
            {loaded.family.invites.length === 0 ? (
              <p className={`mist ${styles.quiet}`}>{copy.waitingEmpty}</p>
            ) : (
              <ul className={styles.list}>
                {loaded.family.invites.map((invite) => {
                  const label =
                    invite.purpose === 'join'
                      ? `${copy.joinFor}${invite.note ? `: ${invite.note}` : ''}`
                      : `${copy.resetFor} ${invite.forName ?? ''}`;
                  return (
                    <li key={invite.id} className={`card ${styles.member}`}>
                      <div className={styles.who}>
                        <span className={styles.name}>{label}</span>
                        <span className={styles.meta}>
                          {copy.expires} {dayOf(invite.expiresAt)}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        aria-label={`${copy.cancel}: ${label}`}
                        onClick={() => void cancel(invite)}
                      >
                        <Icon name="close" size={18} />
                        {copy.cancel}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className={`card ${styles.storage}`} aria-labelledby="storage-heading">
            <h2 id="storage-heading">{copy.storageHeading}</h2>
            <meter
              className={styles.meter}
              min={0}
              max={loaded.family.storage.limitBytes}
              low={loaded.family.storage.limitBytes * 0.7}
              high={loaded.family.storage.limitBytes * 0.9}
              optimum={0}
              value={loaded.family.storage.usedBytes}
              aria-labelledby="storage-heading"
            />
            <p>
              <strong>{megabytes(loaded.family.storage.usedBytes)}</strong> {copy.storageOf}{' '}
              {megabytes(loaded.family.storage.limitBytes)} {copy.storageUsed}
            </p>
          </section>
        </>
      ) : null}
    </article>
  );
}

function InviteForm({ onMade }: { onMade: (code: string) => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      const { code } = await inviteToJoin(note);
      setNote('');
      onMade(code);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={`card ${styles.form}`} onSubmit={submit} aria-labelledby="invite-heading">
      <h2 id="invite-heading">{copy.inviteHeading}</h2>
      <p className={styles.intro}>{copy.inviteIntro}</p>
      <div className="field">
        <label htmlFor="invite-note">{copy.noteLabel}</label>
        <input
          id="invite-note"
          className="input"
          type="text"
          value={note}
          maxLength={NOTE_MAX}
          autoComplete="off"
          aria-describedby="invite-note-hint"
          onChange={(event) => setNote(event.target.value)}
        />
        <span id="invite-note-hint" className="hint">
          {copy.noteHint}
        </span>
      </div>
      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        <Icon name="plus" size={18} />
        {busy ? copy.working : copy.inviteSubmit}
      </button>
    </form>
  );
}

function LinkToSend({ made }: { made: MadeLink }) {
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(made.url);
      setCopied(true);
    } catch {
      // No clipboard to write to: the link is selected for the writer to copy by hand.
      field.current?.select();
    }
  };

  return (
    <section className={`card ${styles.link}`} aria-labelledby="link-heading">
      <h2 id="link-heading">{copy.linkHeading}</h2>
      <p>{made.purpose === 'join' ? copy.linkJoin : copy.linkReset}</p>
      <div className="field">
        <label htmlFor="made-link">{copy.linkLabel}</label>
        <input
          ref={field}
          id="made-link"
          className={`input ${styles.url}`}
          type="text"
          value={made.url}
          readOnly
          onFocus={(event) => event.target.select()}
        />
      </div>
      <div className={styles.actions}>
        <button type="button" className="btn btn-primary" onClick={() => void copyLink()}>
          <Icon name="check" size={18} />
          {copy.copy}
        </button>
        <p className={styles.copied} role="status">
          {copied ? copy.copied : ''}
        </p>
      </div>
    </section>
  );
}
