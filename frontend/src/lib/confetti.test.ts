import { describe, expect, it, vi } from 'vitest';
import {
  burstSize,
  cannons,
  COLOURS,
  DRAG,
  draw,
  fire,
  GRAVITY,
  SPEED,
  SPREAD,
  step,
  type Cannon,
  type Paper,
  type Piece,
} from './confetti';

const left: Cannon = { x: 0, y: 800, aim: -Math.PI / 3 };
const fixed = (value: number) => () => value;

const piece = (over: Partial<Piece> = {}): Piece => ({
  x: 100,
  y: 500,
  vx: 0,
  vy: 0,
  angle: 0,
  spin: 0,
  width: 12,
  height: 8,
  colour: COLOURS[0],
  shape: 'strip',
  ...over,
});

describe('cannons and burstSize', () => {
  it('puts a cannon in each bottom corner, firing up and inwards', () => {
    const [a, b] = cannons(1000, 700);
    expect(a).toMatchObject({ x: 0, y: 700 });
    expect(b).toMatchObject({ x: 1000, y: 700 });
    expect(Math.cos(a.aim)).toBeGreaterThan(0); // to the right
    expect(Math.sin(a.aim)).toBeLessThan(0); // and up
    expect(Math.cos(b.aim)).toBeLessThan(0); // to the left
    expect(Math.sin(b.aim)).toBeLessThan(0);
    expect(cannons(1000, 700)).toHaveLength(2);
  });

  it('fires a handful on a phone and a cloud on a desktop, within limits', () => {
    expect(burstSize(375)).toBe(40);
    expect(burstSize(1360)).toBe(136);
    expect(burstSize(3000)).toBe(140);
    expect(burstSize(0)).toBe(40);
  });
});

describe('fire', () => {
  it('makes `count` pieces at the cannon, each thrown within its spray', () => {
    const pieces = fire(left, 50);
    expect(pieces).toHaveLength(50);
    for (const each of pieces) {
      expect(each.x).toBe(left.x);
      expect(each.y).toBe(left.y);
      const speed = Math.hypot(each.vx, each.vy);
      expect(speed).toBeGreaterThanOrEqual(SPEED.min - 1e-9);
      expect(speed).toBeLessThanOrEqual(SPEED.max);
      const aim = Math.atan2(each.vy, each.vx);
      expect(Math.abs(aim - left.aim)).toBeLessThanOrEqual(SPREAD + 1e-9);
      expect(COLOURS).toContain(each.colour);
      expect(['strip', 'dot']).toContain(each.shape);
      expect(each.height).toBeGreaterThanOrEqual(6);
    }
  });

  it('is deterministic for a given random: the lowest draw is the slowest strip on the near edge', () => {
    const [low] = fire(left, 1, fixed(0));
    expect(Math.hypot(low.vx, low.vy)).toBeCloseTo(SPEED.min);
    expect(Math.atan2(low.vy, low.vx)).toBeCloseTo(left.aim - SPREAD);
    expect(low.shape).toBe('strip');
    expect(low.width).toBeCloseTo(6 * 1.8);
    expect(low.colour).toBe(COLOURS[0]);
    expect(low.angle).toBe(0);
    expect(low.spin).toBe(-12);
  });

  it('the highest draw is the fastest dot in the last colour, and never off the end of the list', () => {
    const [high] = fire(left, 1, fixed(0.999999));
    expect(Math.hypot(high.vx, high.vy)).toBeCloseTo(SPEED.max, 0);
    expect(high.shape).toBe('dot');
    expect(high.width).toBe(high.height);
    expect(high.colour).toBe(COLOURS[COLOURS.length - 1]);
    const [edge] = fire(left, 1, fixed(1));
    expect(edge.colour).toBe(COLOURS[COLOURS.length - 1]);
  });

  it('fires nothing for a count of zero', () => {
    expect(fire(left, 0)).toEqual([]);
  });
});

describe('step', () => {
  it('pulls a piece down and slows it in the air', () => {
    const [after] = step([piece({ vx: 100, vy: 0 })], 0.5, 800);
    const keep = Math.exp(-DRAG * 0.5);
    expect(after.vx).toBeCloseTo(100 * keep);
    expect(after.vy).toBeCloseTo(GRAVITY * 0.5 * keep);
    expect(after.x).toBeCloseTo(100 + after.vx * 0.5);
    expect(after.y).toBeCloseTo(500 + after.vy * 0.5);
  });

  it('turns a piece by its spin', () => {
    const [after] = step([piece({ spin: 2 })], 0.25, 800);
    expect(after.angle).toBeCloseTo(0.5);
  });

  it('changes nothing over no time at all', () => {
    const before = piece({ vx: 300, vy: -400, angle: 1 });
    expect(step([before], 0, 800)[0]).toEqual(before);
  });

  it('drops a piece once it has fallen past the floor, and keeps one still over it', () => {
    const falling = piece({ y: 790, vy: 400, height: 8 });
    expect(step([falling], 0.01, 800)).toHaveLength(1);
    expect(step([falling], 0.1, 800)).toHaveLength(0);
    expect(step([], 0.1, 800)).toEqual([]);
  });

  it('leaves the pieces it was given alone', () => {
    const before = piece({ vy: 10 });
    const copy = { ...before };
    step([before], 0.1, 800);
    expect(before).toEqual(copy);
  });

  it('comes to a steady fall: the air balances gravity', () => {
    let pieces = [piece({ vy: 0, y: -1e9 })];
    for (let i = 0; i < 400; i += 1) pieces = step(pieces, 0.016, 1e12);
    const terminal = pieces[0].vy;
    pieces = step(pieces, 0.016, 1e12);
    expect(pieces[0].vy).toBeCloseTo(terminal, 0);
    expect(terminal).toBeGreaterThan(400);
    expect(terminal).toBeLessThan(800);
  });
});

describe('draw', () => {
  function recorder() {
    const calls: string[] = [];
    const paper: Paper = {
      fillStyle: '',
      clearRect: vi.fn((...args: number[]) => calls.push(`clear ${args.join(',')}`)),
      save: vi.fn(() => calls.push('save')),
      restore: vi.fn(() => calls.push('restore')),
      translate: vi.fn((x: number, y: number) => calls.push(`at ${x},${y}`)),
      rotate: vi.fn((angle: number) => calls.push(`turn ${angle}`)),
      fillRect: vi.fn((...args: number[]) => calls.push(`rect ${args.map((n) => n.toFixed(2)).join(',')}`)),
      beginPath: vi.fn(() => calls.push('path')),
      arc: vi.fn((...args: number[]) => calls.push(`arc ${args.map((n) => n.toFixed(2)).join(',')}`)),
      fill: vi.fn(() => calls.push('fill')),
    };
    return { paper, calls };
  }

  it('clears the stage, then draws each piece in its own place, turned, in its colour', () => {
    const { paper, calls } = recorder();
    draw(paper, [piece({ x: 10, y: 20, angle: 0, colour: '#abc' })], 300, 200);
    expect(calls).toEqual([
      'clear 0,0,300,200',
      'save',
      'at 10,20',
      'turn 0',
      'rect -6.00,-1.20,12.00,2.40',
      'restore',
    ]);
    expect(paper.fillStyle).toBe('#abc');
  });

  it('draws a dot as a circle of its size', () => {
    const { paper, calls } = recorder();
    draw(paper, [piece({ shape: 'dot', height: 8, angle: 1 })], 300, 200);
    expect(calls).toEqual([
      'clear 0,0,300,200',
      'save',
      'at 100,500',
      'turn 1',
      'path',
      'arc 0.00,0.00,4.00,0.00,6.28',
      'fill',
      'restore',
    ]);
  });

  it('a strip flutters: tallest a quarter turn in, thinnest flat', () => {
    const { paper } = recorder();
    draw(paper, [piece({ angle: Math.PI / 4, height: 10 })], 300, 200);
    expect(paper.fillRect).toHaveBeenLastCalledWith(-6, -5, 12, 10);
    draw(paper, [piece({ angle: 0, height: 10 })], 300, 200);
    expect(paper.fillRect).toHaveBeenLastCalledWith(-6, -1.5, 12, 3);
  });

  it('only clears when there is nothing to draw', () => {
    const { paper, calls } = recorder();
    draw(paper, [], 300, 200);
    expect(calls).toEqual(['clear 0,0,300,200']);
  });
});
