import { useEffect, useRef } from 'react';
import {
  catScale,
  catTransform,
  clampX,
  driftOf,
  frameAt,
  holding,
  nextMove,
  pawsAt,
  pickTarget,
  planEnter,
  planExit,
  releaseLeft,
  spotsIn,
  type CatAt,
  type Chase,
  type Drift,
  type Spot,
  type Stage,
} from '../lib/cat';
import styles from './ForestCat.module.css';

/** The longest step one frame may take, so a tab coming back from the background resumes, not jumps. */
const MAX_STEP = 50;
/** How much of the way to the paws a held pixie moves each frame: quick, but never a jump. */
const GRIP = 0.4;

/**
 * Tesni, a small Siamese cat who walks along the top of the home page's
 * Workshop cards (Rick, 2026-10-06). Called (`out`), she runs in from the
 * left edge of the screen and sits watching the pixies of the forest; when
 * one drifts low enough she dashes under it, crouches and pounces, aiming
 * where it will be; she catches it, pulls it down, pins it on the card a
 * moment and lets it go, and it floats back to its own path. The light orbs
 * she leaves alone. Sprayed (`out` false), she finishes what she is doing
 * and runs off the way she came.
 *
 * Her layer sits just above its parent (which is positioned), so its
 * bottom edge is the cards' top edge, and it scrolls with them. In front of
 * the page there, but never in the way: clicks pass through her. Hidden
 * from assistive technology; for people who prefer reduced motion she just
 * sits there while called.
 *
 * She moves by setting SVG `transform`, `data-pose` and `visibility`
 * attributes, and moves a caught pixie (with its clearing in the mist) by
 * the `transform` of the forest's `[data-hold]` groups: never a style, so
 * the site's Content-Security-Policy (no inline styles) holds.
 */
export function ForestCat({ out }: { out: boolean }) {
  const layer = useRef<SVGSVGElement>(null);
  const cat = useRef<SVGGElement>(null);
  const wanted = useRef(out);
  const wake = useRef<() => void>(() => {});

  useEffect(() => {
    const svg = layer.current;
    const body = cat.current;
    if (!svg || !body) return;

    let stage = measure(svg);
    // Only what changed is written, so a sitting cat costs nothing a frame.
    const draw = (x: number, lift: number, pose: string, facing: 1 | -1, onStage: boolean) => {
      const scale = catScale(stage.width);
      const placed = onStage ? clampX(x, stage, scale) : x;
      const transform = catTransform({ x: placed, lift, facing }, stage.floor, scale);
      if (body.getAttribute('transform') !== transform) body.setAttribute('transform', transform);
      if (body.getAttribute('data-pose') !== pose) body.setAttribute('data-pose', pose);
    };
    const show = (seen: boolean) => {
      if (seen) body.removeAttribute('visibility');
      else body.setAttribute('visibility', 'hidden');
    };

    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (still || typeof window.requestAnimationFrame !== 'function') {
      // No running about: sitting a quarter of the way along while called, away otherwise.
      wake.current = () => {
        stage = measure(svg);
        draw(stage.width * 0.25, 0, 'sit', 1, true);
        show(wanted.current);
      };
      wake.current();
      return;
    }

    const onResize = () => {
      stage = measure(svg);
    };
    window.addEventListener('resize', onResize);

    let chase: Chase | null = null;
    let at: CatAt = { x: 0, facing: 1 };
    let elapsed = 0;
    let last: number | null = null;
    let lastId: string | null = null;
    let targetId: string | null = null;
    let runs = 0;
    // Where the target was last seen, and when (on the cat's own clock), to tell how fast it drifts.
    let seen: { spot: Spot; at: number } | null = null;
    let clock = 0;
    let frame = 0;
    // A caught pixie: how far it has been moved off its path (in the forest's own units), and,
    // once let go, from how far and since when it has been floating home.
    let held: {
      prey: string;
      dx: number;
      dy: number;
      letGo: { at: number; dx: number; dy: number } | null;
    } | null = null;

    const carry = (current: Chase, f: ReturnType<typeof frameAt>) => {
      if (current.prey && holding(current, elapsed)) {
        if (held?.letGo) {
          // Caught again while still floating home: from where it is now; another pixie goes straight home.
          const left = releaseLeft(clock - held.letGo.at);
          if (held.prey === current.prey)
            held = { ...held, dx: held.letGo.dx * left, dy: held.letGo.dy * left, letGo: null };
          else moveHeld(held.prey, 0, 0);
        }
        if (held?.prey !== current.prey) held = { prey: current.prey, dx: 0, dy: 0, letGo: null };
        const pull = pullToward(current.prey, svg, pawsAt(f, stage, catScale(stage.width)));
        if (pull) {
          held.dx += pull.dx * GRIP;
          held.dy += pull.dy * GRIP;
          moveHeld(current.prey, held.dx, held.dy);
        }
      } else if (held) {
        held.letGo ??= { at: clock, dx: held.dx, dy: held.dy };
        const left = releaseLeft(clock - held.letGo.at);
        moveHeld(held.prey, held.letGo.dx * left, held.letGo.dy * left);
        if (left === 0) held = null;
      }
    };

    const tick = (now: number) => {
      frame = 0;
      if (!chase) return;
      const step = last === null ? 0 : Math.min(Math.max(now - last, 0), MAX_STEP);
      elapsed += step;
      clock += step;
      last = now;
      // Sprayed while sitting: off at once (any other move is finished first).
      if (!wanted.current && chase.kind === 'rest') {
        chase = planExit(at, stage, catScale(stage.width));
        elapsed = 0;
      }
      const f = frameAt(chase, elapsed);
      const running = chase.kind === 'enter' || chase.kind === 'exit';
      draw(f.x, f.lift, f.pose, f.facing, !running);
      if (chase.kind !== 'rest') at = { x: f.x, facing: f.facing };
      carry(chase, f);
      if (f.done) {
        at = { x: f.x, facing: f.facing };
        if (chase.kind === 'exit') {
          // Gone: out of sight until called again; a pixie still floating home is put straight back.
          chase = null;
          show(false);
          if (held) moveHeld(held.prey, 0, 0);
          held = null;
          return;
        }
        stage = measure(svg);
        const scale = catScale(stage.width);
        if (!wanted.current) {
          chase = planExit(at, stage, scale);
        } else {
          let target: Spot | null = null;
          if (chase.kind === 'rest') {
            target = pickTarget(spotsIn(document, svg), stage, lastId, Math.random, scale);
            targetId = target?.id ?? null;
            runs = 0;
          } else if (chase.kind === 'run' || chase.kind === 'crouch') {
            const now = spotsIn(document, svg).filter((s) => s.id === targetId);
            target = pickTarget(now, stage, null, Math.random, scale);
          }
          let drift: Drift | undefined;
          if (target) {
            if (seen && chase.kind === 'crouch') drift = driftOf(seen.spot, target, clock - seen.at);
            seen = { spot: target, at: clock };
          }
          chase = nextMove(chase, at, target, stage, scale, runs, drift);
          if (chase.kind === 'run') runs += 1;
          if (chase.kind === 'rest' && targetId !== null) {
            lastId = targetId;
            targetId = null;
          }
        }
        elapsed = 0;
      }
      frame = window.requestAnimationFrame(tick);
    };

    // Called while away: in she runs. Called again while leaving: she turns back from where she is.
    wake.current = () => {
      if (!wanted.current || (chase && chase.kind !== 'exit')) return;
      stage = measure(svg);
      chase = planEnter(stage, catScale(stage.width), Math.random, chase ? at.x : undefined);
      elapsed = 0;
      last = null;
      show(true);
      if (!frame) frame = window.requestAnimationFrame(tick);
    };
    show(false);
    wake.current();

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
      // Leaving with a pixie caught: it goes straight back to its path.
      if (held) moveHeld(held.prey, 0, 0);
    };
  }, []);

  useEffect(() => {
    wanted.current = out;
    wake.current();
  }, [out]);

  return (
    <svg ref={layer} className={styles.layer} focusable="false" aria-hidden="true" data-cat="">
      <defs>
        <linearGradient id="tesni-coat" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ece0c9" />
          <stop offset="1" stopColor="#faf5ea" />
        </linearGradient>
        <linearGradient id="tesni-leg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d9c6a8" />
          <stop offset="0.45" stopColor="#5a4234" />
          <stop offset="1" stopColor="#3a291f" />
        </linearGradient>
        <radialGradient id="tesni-mask" cx="0.62" cy="0.62" r="0.62">
          <stop offset="0" stopColor="#3a291f" />
          <stop offset="0.55" stopColor="#45322a" stopOpacity="0.95" />
          <stop offset="1" stopColor="#6b5242" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g ref={cat} className={styles.cat} data-pose="sit" transform="translate(-200 0)" visibility="hidden">
        <CatDrawing />
      </g>
    </svg>
  );
}

/** Moves a pixie and its clearing in the mist off their path by (dx, dy) of the forest's units; 0, 0 puts them back. */
function moveHeld(prey: string, dx: number, dy: number) {
  const r = (n: number) => Math.round(n * 10) / 10;
  for (const group of document.querySelectorAll('[data-hold]')) {
    if (group.getAttribute('data-hold') !== prey) continue;
    if (r(dx) === 0 && r(dy) === 0) group.removeAttribute('transform');
    else group.setAttribute('transform', `translate(${r(dx)} ${r(dy)})`);
  }
}

/**
 * How far, in the forest's own units, the pixie is from the cat's paws
 * (given in the cat layer's pixels), or null when that cannot be measured.
 */
function pullToward(prey: string, layerSvg: SVGSVGElement, paws: { x: number; y: number }) {
  const pixie = [...document.querySelectorAll('[data-pixie]')].find(
    (p) => p.getAttribute('data-pixie') === prey,
  );
  const scale = pixie instanceof SVGGraphicsElement ? pixie.ownerSVGElement?.getScreenCTM?.() : null;
  if (!pixie || !scale || !scale.a || !scale.d) return null;
  const box = pixie.getBoundingClientRect();
  const origin = layerSvg.getBoundingClientRect();
  return {
    dx: (origin.left + paws.x - (box.left + box.width / 2)) / scale.a,
    dy: (origin.top + paws.y - (box.top + box.height / 2)) / scale.d,
  };
}

/** The layer's width, its bottom edge as the floor, and the x just past the screen's left edge. */
function measure(svg: SVGSVGElement): Stage {
  const box = svg.getBoundingClientRect();
  return { width: box.width, floor: box.height, off: -box.left - 2 * 36 };
}

const COAT = 'url(#tesni-coat)';
const LEG = 'url(#tesni-leg)';
const MASK = 'url(#tesni-mask)';

/**
 * A seal-point Siamese, side on, facing right, feet on (40, 57) of an
 * 80 by 60 drawing: a cream coat shading lighter underneath, dark brown
 * points (ears, face, legs, tail) and blue almond eyes. One drawing a pose;
 * CSS shows the one named by the group's `data-pose`.
 */
function CatDrawing() {
  return (
    <g transform="translate(-40 -57)">
      <g className={`${styles.pose} ${styles.sit}`}>
        <path
          className={`${styles.tailLine} ${styles.tail}`}
          d="M24.5 53 C 29 60, 37 54, 43 58.4 S 53 59.6, 57 53.4"
        />
        <path
          className={styles.coat}
          fill={COAT}
          d="M22 56.6 C 17.6 48, 21.5 36.5, 31.5 33 C 38 30.8, 43.5 26, 46.5 18.5 L 56 19 C 57.4 28, 56.4 40.5, 54 48.4 C 53 52, 52 55, 50.2 56.8 Z"
        />
        <ellipse className={styles.shade} cx="33" cy="47.5" rx="10.5" ry="8.6" />
        <path fill={LEG} d="M47 43 V56 Q47 57.4 48.6 57.4 H50 Q51.4 57.4 51.4 56 V43 Z" />
        <path fill={LEG} className={styles.far} d="M51 43 V55.6 Q51 57 52.4 57 H53.6 Q55 57 55 55.6 V43 Z" />
        <ellipse className={styles.point} cx="30" cy="56.3" rx="6.2" ry="1.9" />
        <Head x={54} y={15} />
      </g>
      <g className={`${styles.pose} ${styles.run}`}>
        <path className={styles.tailLine} d="M19 32 C 13 25.5, 7 37.5, 1 31.4 S -9 25, -15 30.4" />
        <g className={styles.legsA}>
          <path
            className={styles.leg}
            stroke={LEG}
            d="M53 37 Q60 44 64.5 52.5 M50 38.5 Q47 47 45 55.5 M22 37.5 Q14 44 9.5 50 M26 39 Q30 47 32 55.5"
          />
        </g>
        <g className={styles.legsB}>
          <path
            className={styles.leg}
            stroke={LEG}
            d="M53 37 Q55.5 47 52.5 55.5 M50 38.5 Q53 47 56.5 54.5 M22 37.5 Q28 46 34 53.5 M25 39 Q28 47 27 55.5"
          />
        </g>
        <path
          className={styles.coat}
          fill={COAT}
          d="M16 34 C 18 28, 30 26, 42 27 C 50 27.5, 56 28, 58.4 31 C 59.4 35, 56 40, 50 41 C 40 42.5, 26 42, 20 40 C 16 39, 15 36.5, 16 34 Z"
        />
        <Head x={64} y={26} back />
      </g>
      <g className={`${styles.pose} ${styles.crouch}`}>
        <path
          className={`${styles.tailLine} ${styles.twitch}`}
          d="M19 46.2 C 14 40.6, 8 51.4, 2 45.8 S -9 40.4, -14.5 44.8"
        />
        <path className={styles.leg} stroke={LEG} d="M55 52 L59.5 55.6 M23.5 52 L24 55.8" />
        <ellipse className={styles.point} cx="61" cy="56.2" rx="4.2" ry="1.6" />
        <ellipse className={styles.point} cx="24.5" cy="56.3" rx="5" ry="1.7" />
        <path
          className={styles.coat}
          fill={COAT}
          d="M18 47 C 18 41, 24 38, 30 39 C 38 40.5, 48 44, 56 46 C 60 47, 61 51, 58 53 C 50 55, 30 55, 22 54 C 18 53, 17 50, 18 47 Z"
        />
        <ellipse className={styles.shade} cx="26" cy="46.5" rx="8.4" ry="7.4" />
        <Head x={64} y={46} wide />
      </g>
      <g className={`${styles.pose} ${styles.leap}`}>
        <path
          className={styles.tailLine}
          d="M20.5 45 C 15.5 41.4, 8.5 53, 2.6 49.6 S -7.6 48.8, -11.5 56.4"
        />
        <path
          className={styles.leg}
          stroke={LEG}
          d="M24 44 Q16 49 10 53 M27 46 Q21 52 17 57 M55 28 Q64 26 72 29 M56 31 Q65 31 73 33"
        />
        <path
          className={styles.coat}
          fill={COAT}
          d="M18 44 C 22 38, 34 32, 46 27 C 52 24.5, 57 23, 59 25 C 61 28, 58 32, 52 35 C 42 40, 30 45, 23 47 C 19 48, 17 46.5, 18 44 Z"
        />
        <Head x={63} y={18} back />
      </g>
    </g>
  );
}

/**
 * Head, facing right, centred on (x, y): a cream skull with the dark mask
 * fading into it, two dark ears (pressed back when running or leaping), an
 * almond blue eye with a glint (wide when stalking), and whiskers.
 */
function Head({
  x,
  y,
  back = false,
  wide = false,
}: {
  x: number;
  y: number;
  back?: boolean;
  wide?: boolean;
}) {
  const ears = back
    ? 'M-6.6 -3.6 Q-8 -10.4 -6 -11.6 Q-3.2 -9 -2 -5.2 Z M-1 -6.4 Q1.4 -12.6 4 -12.8 Q4.8 -9 4 -5 Z'
    : 'M-6.8 -3.2 Q-7.2 -10.6 -5.6 -12 Q-2 -9.4 -0.6 -5.6 Z M1 -6 Q4.2 -11.8 6.6 -12.2 Q7.6 -8 6.6 -3.6 Z';
  const inner = back
    ? 'M0.2 -6.4 Q2 -10.6 3.2 -10.8 Q3.6 -8.4 3.2 -6 Z'
    : 'M2.4 -6 Q4.6 -9.8 5.8 -10 Q6.3 -7.6 5.8 -4.8 Z';
  const eye = wide
    ? 'M2.4 -1.6 Q4.4 -3.5 6.4 -1.6 Q4.4 0.3 2.4 -1.6 Z'
    : 'M2.6 -1.4 Q4.4 -2.8 6.2 -1.4 Q4.4 -0.2 2.6 -1.4 Z';
  return (
    <g transform={`translate(${x} ${y})`}>
      <path className={styles.point} d={ears} />
      <path className={styles.innerEar} d={inner} />
      <ellipse className={styles.coat} fill={COAT} cx="0" cy="0" rx="8.4" ry="7.8" />
      <ellipse fill={MASK} cx="3.6" cy="1.6" rx="6.4" ry="6" />
      <path className={styles.eye} d={eye} />
      <ellipse className={styles.pupil} cx="4.4" cy="-1.5" rx="0.55" ry={wide ? 1.3 : 1} />
      <circle className={styles.glint} cx="4.9" cy="-2" r="0.38" />
      <path className={styles.whisker} d="M7.4 3.2 L13.6 2 M7.4 3.9 L13.6 4.6 M7.2 4.6 L12.6 6.6" />
    </g>
  );
}
