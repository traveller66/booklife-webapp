import { useEffect, useId, useRef, useState } from 'react';
import { greeting as words, type Celebration } from '../content/site';
import { celebrationOn, fingerprint, REPEAT_EVERY } from '../lib/celebrations';
import { burstSize, cannons, draw, fire, step, type Piece } from '../lib/confetti';
import { playFanfare } from '../lib/fanfare';
import { useAccount } from './account-context';
import styles from './BirthdayGreeting.module.css';

/** The longest step one frame may take, so a tab coming back from the background resumes, not jumps. */
const MAX_STEP = 50;
/** A fresh volley this often while the card is up, milliseconds. */
const VOLLEY_EVERY = 1500;
/** How big a later volley is beside the first. */
const VOLLEY_SHARE = 0.35;

interface Round {
  celebration: Celebration;
  /** Whose: the card is only shown while this account is the one signed in. */
  accountId: string;
  /** Counts up on every showing, so each one is a fresh card, a fresh volley and the tune again. */
  round: number;
}

/**
 * "Happy Birthday, Natahlia!" (step 35): for the account whose email the
 * content names, on the day, a card over everything with confetti from the
 * bottom corners and the tune. It opens when they sign in or arrive signed
 * in on the day, and again every half hour while they stay; Hooray! closes
 * it; signing out takes it away. The confetti is drawn on a canvas by the
 * pure functions in lib/confetti.ts; the sound is lib/fanfare.ts through the
 * Web Audio API, which a browser lets play only once the person has clicked
 * or typed on the page (after signing in they have; arriving signed in, the
 * first click or key starts it, the Hooray button included). With reduced
 * motion there is no confetti; the card and the tune stay.
 */
export function BirthdayGreeting() {
  const { account, status } = useAccount();
  const [showing, setShowing] = useState<Round | null>(null);
  const accountId = account?.id;
  const email = account?.email;
  const sound = useRef<AudioContext | null>(null);
  const stopTune = useRef<(() => void) | null>(null);

  // Whose birthday it is: looked up when someone signs in, then every half hour while they stay.
  useEffect(() => {
    if (status !== 'signed-in' || !accountId || !email) return;
    let cancelled = false;
    let timer: number | undefined;
    let round = 0;
    void fingerprint(email).then((print) => {
      if (cancelled || print === null) return;
      const look = () => {
        const today = celebrationOn(print, new Date());
        if (!today) return;
        round += 1;
        setShowing({ celebration: today, accountId, round });
      };
      look();
      timer = window.setInterval(look, REPEAT_EVERY);
    });
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      // Signing out ends the party, tune and all.
      stopTune.current?.();
      stopTune.current = null;
    };
  }, [status, accountId, email]);

  const card = status === 'signed-in' && showing?.accountId === accountId ? showing : null;
  const round = card?.round ?? 0;

  // The sound, once a card is up: now if the browser allows, else at the first click or key.
  useEffect(() => {
    if (round === 0) return;
    const Context = window.AudioContext;
    if (typeof Context !== 'function') return;
    let context = sound.current;
    if (!context) {
      try {
        context = new Context();
      } catch {
        return;
      }
      sound.current = context;
    }
    const ready = context;
    const begin = () => {
      stopTune.current?.();
      stopTune.current = playFanfare(ready);
    };
    if (ready.state === 'running') {
      begin();
      return;
    }
    const gesture = () => {
      letGo();
      ready
        .resume()
        .then(begin)
        .catch(() => {
          // Still not allowed: the party is quiet.
        });
    };
    const letGo = () => {
      window.removeEventListener('pointerdown', gesture, true);
      window.removeEventListener('keydown', gesture, true);
    };
    window.addEventListener('pointerdown', gesture, true);
    window.addEventListener('keydown', gesture, true);
    return letGo;
  }, [round]);

  // Leaving the site altogether lets go of the speakers.
  useEffect(
    () => () => {
      stopTune.current?.();
      stopTune.current = null;
      void sound.current?.close().catch(() => {});
      sound.current = null;
    },
    [],
  );

  if (!card) return null;
  return <Party key={card.round} celebration={card.celebration} onClose={() => setShowing(null)} />;
}

/** The card itself, over the whole screen, with the confetti behind it. Each showing is a fresh one. */
function Party({ celebration, onClose }: { celebration: Celebration; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const heading = useId();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.hasAttribute('open')) element.showModal();
  }, []);

  // The confetti: both cannons at once, then a smaller volley every so often while the card is up.
  useEffect(() => {
    const stage = canvas.current;
    if (!stage) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (still || typeof window.requestAnimationFrame !== 'function') return;
    const paper = stage.getContext('2d');
    if (!paper) return;

    let width = 0;
    let height = 0;
    const measure = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      if (stage.width !== width) stage.width = width;
      if (stage.height !== height) stage.height = height;
    };
    measure();

    let pieces: Piece[] = [];
    const volley = (share: number) => {
      const count = Math.round(burstSize(width) * share);
      for (const cannon of cannons(width, height)) pieces = pieces.concat(fire(cannon, count));
    };
    volley(1);

    let last: number | null = null;
    let sinceVolley = 0;
    let frame = 0;
    const tick = (now: number) => {
      const elapsed = Math.min(MAX_STEP, last === null ? 16 : now - last);
      last = now;
      sinceVolley += elapsed;
      if (sinceVolley >= VOLLEY_EVERY) {
        sinceVolley = 0;
        volley(VOLLEY_SHARE);
      }
      pieces = step(pieces, elapsed / 1000, height);
      draw(paper, pieces, width, height);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    window.addEventListener('resize', measure);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
    };
  }, []);

  return (
    <dialog ref={dialog} className={styles.party} aria-labelledby={heading} onClose={onClose}>
      <canvas ref={canvas} className={styles.confetti} aria-hidden="true" />
      <div className={styles.card}>
        <p className={styles.balloons} aria-hidden="true">
          🎂 🎈 🎉
        </p>
        <h2 id={heading}>{celebration.heading}</h2>
        <p>{celebration.text}</p>
        <button type="button" className="btn btn-primary" onClick={onClose}>
          {words.close}
        </button>
      </div>
    </dialog>
  );
}
