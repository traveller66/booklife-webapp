/**
 * The Siamese cat that walks along the top of the home page's Workshop
 * cards: what it goes after, and where it is at any moment. Pure functions,
 * so every move can be checked without a browser; `ForestCat` reads where
 * the pixies are from the page and draws what these return.
 *
 * The cat goes after pixies only, and only once one drifts low enough to
 * reach; it leaves the light orbs alone (Rick, 2026-10-06). Until then it
 * sits and watches. A chase is a few short moves (run, crouch, pounce, pin)
 * and the cat looks again where the pixie is before each one; before the
 * pounce it leads the pixie, aiming where it will be at the top of the
 * jump. It catches it there, pulls it down, pins it under a front paw on
 * the card a moment, and lets it go; the pixie floats back to its own path.
 * Called, she runs in from past the left edge of the screen; sprayed, she
 * finishes what she is doing and runs off the same way.
 *
 * Everything is in the cat layer's own pixels: x from the left edge, and
 * `lift` as the height of the cat's feet above the floor (the cards' top edge).
 */

/** How the cat moves. Distances in pixels at full size, times in milliseconds. */
export const CAT = {
  /** Half the cat's drawn width, so it never runs off an edge. */
  halfWidth: 36,
  /** Room kept between the cat and each edge of the cards. */
  edge: 8,
  /** Its dash: pixels a millisecond (quick, so a pixie has little time to drift). */
  speed: 0.55,
  /** The shortest run worth running. */
  minRun: 250,
  /** Close enough to crouch where it stands. */
  closeEnough: 24,
  /** How far before the top of its pounce it crouches; it lands as far past. */
  reach: 60,
  /** Runs after one pixie before it gives up and sits. */
  maxRuns: 3,
  /** Crouched and wiggling before the pounce: short, so the pixie has little time to drift. */
  crouch: 350,
  /** Crouched again after a landing with nothing caught. */
  landing: 400,
  /** The lowest pounce, and the highest: twice the first version's 170 (Rick, 2026-10-06). */
  minLeap: 40,
  maxLeap: 340,
  /** Where the front paws are at the top of a pounce, from the feet, in the drawing. */
  paws: { ahead: 32, up: 26 },
  /** Where a front paw holds a pinned pixie, from the feet, in the drawing: a little above the card. */
  pin: { ahead: 22, up: 14 },
  /** How long it keeps a pixie pinned, and how long the pixie takes to float home after. */
  pinMs: 1300,
  releaseMs: 1800,
  /** The fastest drift it believes, in pixels a millisecond; more is a measuring slip (a scroll, a resize). */
  maxDrift: 0.4,
  /** Sitting after a chase. */
  restMin: 2500,
  restMax: 6000,
  /** Watching between looks while no pixie is low enough. */
  watch: 500,
} as const;

export type Pose = 'sit' | 'run' | 'crouch' | 'leap';
export type Facing = 1 | -1;
/** One move of a chase, sitting (resting after one, or watching for the next), or running on or off. */
export type Move = 'rest' | 'run' | 'crouch' | 'leap' | 'land' | 'pin' | 'enter' | 'exit';

/** The middle of a pixie, in the cat layer's pixels. */
export interface Spot {
  id: string;
  x: number;
  y: number;
}

/** The cat layer: its width, the y of the floor the cat stands on, and an x past the screen's left edge. */
export interface Stage {
  width: number;
  floor: number;
  /** Where the cat is out of sight, to the left; off the layer's own left edge when not given. */
  off?: number;
}

export interface CatAt {
  x: number;
  facing: Facing;
}

export interface Segment {
  pose: Pose;
  ms: number;
  from: number;
  to: number;
  /** The top of a pounce; 0 on the ground. */
  lift: number;
  facing: Facing;
}

export interface Chase {
  kind: Move;
  segments: Segment[];
  total: number;
  /** The pixie a pounce catches, or a pin holds (its `data-pixie`). */
  prey?: string;
}

/** How fast a pixie drifts, in pixels a millisecond. */
export interface Drift {
  x: number;
  y: number;
}

export const STILL: Drift = { x: 0, y: 0 };

export interface Frame {
  x: number;
  lift: number;
  pose: Pose;
  facing: Facing;
  done: boolean;
}

/** The middle of every pixie under `root`, in the cat layer's pixels. */
export function spotsIn(root: ParentNode | null, layerSvg: SVGSVGElement): Spot[] {
  if (!root) return [];
  const origin = layerSvg.getBoundingClientRect();
  return [...root.querySelectorAll('[data-pixie]')].map((pixie) => {
    const box = pixie.getBoundingClientRect();
    return {
      id: pixie.getAttribute('data-pixie') ?? '',
      x: box.left + box.width / 2 - origin.left,
      y: box.top + box.height / 2 - origin.top,
    };
  });
}

/** Keeps the cat's middle far enough from both edges for all of it to show. */
export function clampX(x: number, stage: Stage, scale = 1): number {
  const margin = CAT.edge + CAT.halfWidth * scale;
  if (stage.width <= 2 * margin) return stage.width / 2;
  return Math.min(Math.max(x, margin), stage.width - margin);
}

/** Smaller on a narrow screen. */
export function catScale(stageWidth: number): number {
  return stageWidth < 760 ? 0.65 : 0.9;
}

/** How high the feet must go for the front paws to reach the pixie. */
export function liftFor(pixie: Spot, stage: Stage, scale = 1): number {
  return stage.floor - pixie.y - CAT.paws.up * scale;
}

/** Over the cards, above them, and low enough to pounce at. */
export function inReach(pixie: Spot, stage: Stage, scale = 1): boolean {
  return (
    pixie.x >= CAT.edge &&
    pixie.x <= stage.width - CAT.edge &&
    pixie.y >= 0 &&
    pixie.y < stage.floor &&
    liftFor(pixie, stage, scale) <= CAT.maxLeap * scale
  );
}

/**
 * A pixie to go after: one low enough, not the one it just caught if there
 * is another, else null (and the cat watches on).
 */
export function pickTarget(
  spots: readonly Spot[],
  stage: Stage,
  lastId: string | null,
  random: () => number = Math.random,
  scale = 1,
): Spot | null {
  const reachable = spots.filter((s) => inReach(s, stage, scale));
  const fresh = reachable.length > 1 ? reachable.filter((s) => s.id !== lastId) : reachable;
  if (fresh.length === 0) return null;
  return fresh[Math.min(Math.floor(random() * fresh.length), fresh.length - 1)];
}

/**
 * How fast a pixie drifted between two sightings `ms` apart, held to
 * `CAT.maxDrift` each way (a scroll or a resize between them is no drift).
 */
export function driftOf(before: Spot, after: Spot, ms: number): Drift {
  if (ms <= 0) return STILL;
  const hold = (v: number) => Math.min(Math.max(v, -CAT.maxDrift), CAT.maxDrift);
  return { x: hold((after.x - before.x) / ms), y: hold((after.y - before.y) / ms) };
}

/** Sitting still for a few seconds after a chase. */
export function planRest(cat: CatAt, random: () => number = Math.random): Chase {
  return sitting(cat, CAT.restMin + random() * (CAT.restMax - CAT.restMin));
}

/** Sitting and watching a moment, before it looks again for a pixie low enough. */
export function planWatch(cat: CatAt): Chase {
  return sitting(cat, CAT.watch);
}

/** Where the cat is out of sight, to the left of the screen. */
export function offstage(stage: Stage, scale = 1): number {
  return stage.off ?? -2 * CAT.halfWidth * scale;
}

/**
 * Called: a dash in from out of sight (or from `from`, if she was on her way
 * out) to somewhere along the cards' left half.
 */
export function planEnter(
  stage: Stage,
  scale = 1,
  random: () => number = Math.random,
  from = offstage(stage, scale),
): Chase {
  const to = clampX(stage.width * (0.15 + 0.35 * random()), stage, scale);
  return chaseOf('enter', {
    pose: 'run',
    ms: Math.max(CAT.minRun, Math.abs(to - from) / CAT.speed),
    from,
    to,
    lift: 0,
    facing: to >= from ? 1 : -1,
  });
}

/** Sprayed: a dash from where she is to out of sight. */
export function planExit(cat: CatAt, stage: Stage, scale = 1): Chase {
  const to = offstage(stage, scale);
  return chaseOf('exit', {
    pose: 'run',
    ms: Math.max(CAT.minRun, Math.abs(cat.x - to) / CAT.speed),
    from: cat.x,
    to,
    lift: 0,
    facing: -1,
  });
}

/**
 * Toward the pixie: a dash to where a pounce brings the paws up to it, or,
 * already there, a crouch facing it.
 */
export function planApproach(cat: CatAt, pixie: Spot, stage: Stage, scale = 1): Chase {
  const toward = towardOf(cat, pixie);
  const top = pixie.x - toward * CAT.paws.ahead * scale;
  const stop = clampX(top - toward * CAT.reach * scale, stage, scale);
  if (Math.abs(stop - cat.x) <= CAT.closeEnough) return planCrouch({ x: cat.x, facing: toward });
  const facing: Facing = stop >= cat.x ? 1 : -1;
  const ms = Math.max(CAT.minRun, Math.abs(stop - cat.x) / CAT.speed);
  return chaseOf('run', { pose: 'run', ms, from: cat.x, to: stop, lift: 0, facing });
}

/** Crouched where it is, wiggling, eyes on the pixie. */
export function planCrouch(cat: CatAt): Chase {
  return chaseOf('crouch', {
    pose: 'crouch',
    ms: CAT.crouch,
    from: cat.x,
    to: cat.x,
    lift: 0,
    facing: cat.facing,
  });
}

/**
 * The pounce, from where the cat crouches, at where the pixie will be at
 * the top of it (where it is now, carried on by its `drift`): an arc whose
 * top brings the front paws to it, landing as far past as it started
 * before. Higher pounces take a little longer, as a real jump does.
 */
export function planLeap(cat: CatAt, now: Spot, stage: Stage, scale = 1, drift: Drift = STILL): Chase {
  const halfway = leapMs(liftOf(now, stage, scale)) / 2;
  const pixie = { ...now, x: now.x + drift.x * halfway, y: now.y + drift.y * halfway };
  const toward = towardOf(cat, pixie);
  const top = pixie.x - toward * CAT.paws.ahead * scale;
  const across = 2 * (top - cat.x);
  const land = clampX(cat.x + (toward === 1 ? Math.max(across, 0) : Math.min(across, 0)), stage, scale);
  const lift = liftOf(pixie, stage, scale);
  const leap = chaseOf('leap', {
    pose: 'leap',
    ms: leapMs(lift),
    from: cat.x,
    to: land,
    lift,
    facing: toward,
  });
  return { ...leap, prey: now.id };
}

/** Down again with the pixie, pinned under a front paw on the card for a moment. */
export function planPin(cat: CatAt, prey: string): Chase {
  const pin = chaseOf('pin', {
    pose: 'crouch',
    ms: CAT.pinMs,
    from: cat.x,
    to: cat.x,
    lift: 0,
    facing: cat.facing,
  });
  return { ...pin, prey };
}

/** Down again with nothing, crouched for a moment where it landed. */
export function planLanding(cat: CatAt): Chase {
  return chaseOf('land', {
    pose: 'crouch',
    ms: CAT.landing,
    from: cat.x,
    to: cat.x,
    lift: 0,
    facing: cat.facing,
  });
}

/**
 * What the cat does once the move `done` is over, given where its pixie is
 * now (null when there is none low enough any more), how many runs it has
 * made after it, and how fast it drifted while the cat crouched. Watch until
 * a pixie is low enough; run, run again if it drifted, crouch when in place,
 * pounce, pin it, let it go, rest. A pixie that keeps getting away is left
 * after `CAT.maxRuns` runs.
 */
export function nextMove(
  done: Chase,
  cat: CatAt,
  pixie: Spot | null,
  stage: Stage,
  scale: number,
  runs: number,
  drift: Drift = STILL,
  random: () => number = Math.random,
): Chase {
  switch (done.kind) {
    case 'rest':
      return pixie ? planApproach(cat, pixie, stage, scale) : planWatch(cat);
    case 'run':
      return pixie && runs < CAT.maxRuns ? planApproach(cat, pixie, stage, scale) : planRest(cat, random);
    case 'crouch':
      return pixie ? planLeap(cat, pixie, stage, scale, drift) : planRest(cat, random);
    case 'leap':
      return done.prey ? planPin(cat, done.prey) : planLanding(cat);
    case 'land':
    case 'pin':
      return planRest(cat, random);
    case 'enter':
      return planWatch(cat);
    case 'exit':
      return sitting({ x: offstage(stage, scale), facing: -1 }, CAT.restMax);
  }
}

/** Where the cat is, how high, and how it holds itself, `elapsed` ms into a move. */
export function frameAt(chase: Chase, elapsed: number): Frame {
  let start = 0;
  for (const segment of chase.segments) {
    if (elapsed < start + segment.ms) {
      const t = segment.ms > 0 ? (elapsed - start) / segment.ms : 1;
      return at(segment, Math.max(0, t), false);
    }
    start += segment.ms;
  }
  return at(chase.segments[chase.segments.length - 1], 1, true);
}

/**
 * Where the front paws are at a frame, in the cat layer's pixels: up and
 * ahead in a pounce; on the card, holding, otherwise.
 */
export function pawsAt(
  frame: Pick<Frame, 'x' | 'lift' | 'pose' | 'facing'>,
  stage: Stage,
  scale = 1,
): { x: number; y: number } {
  const paw = frame.pose === 'leap' ? CAT.paws : CAT.pin;
  return { x: frame.x + frame.facing * paw.ahead * scale, y: stage.floor - frame.lift - paw.up * scale };
}

/** Is the pixie in the cat's paws `elapsed` ms into a move: from the top of the pounce, and all through the pin. */
export function holding(chase: Chase, elapsed: number): boolean {
  if (!chase.prey) return false;
  return chase.kind === 'pin' || (chase.kind === 'leap' && elapsed >= chase.total / 2);
}

/** How much of the way from its own path a released pixie still is, `ms` after it was let go: it eases home. */
export function releaseLeft(ms: number): number {
  const t = Math.min(Math.max(ms / CAT.releaseMs, 0), 1);
  return (1 - t) ** 3;
}

/** The SVG transform that puts the drawn cat (feet at 0, 0, facing right) there. */
export function catTransform(
  frame: Pick<Frame, 'x' | 'lift' | 'facing'>,
  floor: number,
  scale: number,
): string {
  const r = (n: number) => Math.round(n * 10) / 10;
  return `translate(${r(frame.x)} ${r(floor - frame.lift)}) scale(${frame.facing * scale} ${scale})`;
}

/** The pounce's height for a pixie, between the lowest and the highest. */
function liftOf(pixie: Spot, stage: Stage, scale: number): number {
  return Math.min(Math.max(liftFor(pixie, stage, scale), CAT.minLeap * scale), CAT.maxLeap * scale);
}

/** How long a pounce of that height takes. */
function leapMs(lift: number): number {
  return 200 + 30 * Math.sqrt(lift);
}

function towardOf(cat: CatAt, pixie: Spot): Facing {
  if (pixie.x === cat.x) return cat.facing;
  return pixie.x > cat.x ? 1 : -1;
}

function at(segment: Segment, t: number, done: boolean): Frame {
  const s = segment.pose === 'run' ? easeInOut(t) : t;
  const x = segment.from + (segment.to - segment.from) * s;
  const lift = segment.pose === 'leap' ? 4 * segment.lift * t * (1 - t) : 0;
  return { x, lift, pose: segment.pose, facing: segment.facing, done };
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

function sitting(cat: CatAt, ms: number): Chase {
  return chaseOf('rest', { pose: 'sit', ms, from: cat.x, to: cat.x, lift: 0, facing: cat.facing });
}

function chaseOf(kind: Move, ...segments: Segment[]): Chase {
  return { kind, segments, total: segments.reduce((sum, s) => sum + s.ms, 0) };
}
