/**
 * Confetti as numbers (step 35): pieces fired from a cannon, falling under
 * gravity with a little drag and tumbling as they go. The birthday greeting
 * draws them on a canvas each frame; nothing here knows about the page, so
 * it is tested in plain Node. `random` is injectable for the tests.
 */

export interface Piece {
  x: number;
  y: number;
  /** Pixels a second. */
  vx: number;
  vy: number;
  /** Radians, and radians a second. */
  angle: number;
  spin: number;
  width: number;
  height: number;
  colour: string;
  shape: 'strip' | 'dot';
}

export interface Cannon {
  x: number;
  y: number;
  /** Where it points, in radians: 0 is to the right, -π/2 straight up. */
  aim: number;
}

/** Bright paper. */
export const COLOURS = [
  '#ff595e',
  '#ff924c',
  '#ffca3a',
  '#8ac926',
  '#1982c4',
  '#6a4c93',
  '#ff70a6',
  '#4cc9f0',
] as const;
/** Pixels a second, each second. */
export const GRAVITY = 1100;
/** Air resistance: the share of its speed a piece loses each second, as a rate. */
export const DRAG = 1.6;
/** How wide a cannon sprays, in radians either side of its aim. */
export const SPREAD = 0.55;
/** The slowest and the fastest a piece leaves a cannon, pixels a second. */
export const SPEED = { min: 700, max: 1600 };

/** Two cannons in the bottom corners of a stage this size, firing up and inwards. */
export function cannons(width: number, height: number): Cannon[] {
  return [
    { x: 0, y: height, aim: -Math.PI * 0.32 },
    { x: width, y: height, aim: -Math.PI * 0.68 },
  ];
}

/** How many pieces one cannon fires at once on a stage this wide: a handful on a phone, a cloud on a desktop. */
export function burstSize(width: number): number {
  return Math.min(140, Math.max(40, Math.round(width / 10)));
}

/** `count` pieces leaving a cannon at once. */
export function fire(cannon: Cannon, count: number, random: () => number = Math.random): Piece[] {
  const pieces: Piece[] = [];
  for (let i = 0; i < count; i += 1) {
    const aim = cannon.aim + (random() * 2 - 1) * SPREAD;
    const speed = SPEED.min + random() * (SPEED.max - SPEED.min);
    const strip = random() < 0.7;
    const size = 6 + random() * 6;
    const colour = COLOURS[Math.min(COLOURS.length - 1, Math.floor(random() * COLOURS.length))];
    pieces.push({
      x: cannon.x,
      y: cannon.y,
      vx: Math.cos(aim) * speed,
      vy: Math.sin(aim) * speed,
      angle: random() * Math.PI * 2,
      spin: (random() * 2 - 1) * 12,
      width: strip ? size * 1.8 : size,
      height: size,
      colour,
      shape: strip ? 'strip' : 'dot',
    });
  }
  return pieces;
}

/**
 * The pieces `dt` seconds on: slowed by the air, pulled down, turned; the
 * ones that have fallen past `floor` (the bottom of the stage) are gone.
 */
export function step(pieces: readonly Piece[], dt: number, floor: number): Piece[] {
  const keep = Math.exp(-DRAG * dt);
  const next: Piece[] = [];
  for (const piece of pieces) {
    const vx = piece.vx * keep;
    const vy = (piece.vy + GRAVITY * dt) * keep;
    const y = piece.y + vy * dt;
    if (y - piece.height > floor) continue;
    next.push({ ...piece, x: piece.x + vx * dt, y, vx, vy, angle: piece.angle + piece.spin * dt });
  }
  return next;
}

/** The least a canvas context needs for the drawing: the real one, or a recorder in the tests. */
export interface Paper {
  fillStyle: string | CanvasGradient | CanvasPattern;
  clearRect(x: number, y: number, width: number, height: number): void;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  fillRect(x: number, y: number, width: number, height: number): void;
  beginPath(): void;
  arc(x: number, y: number, radius: number, start: number, end: number): void;
  fill(): void;
}

/** Draws every piece on a cleared stage of `width` by `height`. A strip flutters: its height follows its turn. */
export function draw(paper: Paper, pieces: readonly Piece[], width: number, height: number): void {
  paper.clearRect(0, 0, width, height);
  for (const piece of pieces) {
    paper.save();
    paper.translate(piece.x, piece.y);
    paper.rotate(piece.angle);
    paper.fillStyle = piece.colour;
    if (piece.shape === 'dot') {
      paper.beginPath();
      paper.arc(0, 0, piece.height / 2, 0, Math.PI * 2);
      paper.fill();
    } else {
      const flutter = 0.3 + 0.7 * Math.abs(Math.sin(piece.angle * 2));
      const tall = piece.height * flutter;
      paper.fillRect(-piece.width / 2, -tall / 2, piece.width, tall);
    }
    paper.restore();
  }
}
