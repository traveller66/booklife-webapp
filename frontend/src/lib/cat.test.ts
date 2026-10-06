import { describe, expect, it } from 'vitest';
import {
  CAT,
  STILL,
  catScale,
  catTransform,
  clampX,
  driftOf,
  frameAt,
  holding,
  inReach,
  liftFor,
  nextMove,
  offstage,
  pawsAt,
  pickTarget,
  planApproach,
  planCrouch,
  planEnter,
  planExit,
  planLanding,
  planLeap,
  planPin,
  planRest,
  planWatch,
  releaseLeft,
  spotsIn,
  type Chase,
  type Spot,
  type Stage,
} from './cat';

const stage: Stage = { width: 1000, floor: 790 };
const fixed = (value: number) => () => value;
const blue: Spot = { id: 'blue', x: 600, y: 700 };
const top = blue.x - CAT.paws.ahead; // where her feet are at the top of a pounce at blue
const stop = top - CAT.reach; // where she crouches for it

describe('clampX, catScale and offstage', () => {
  it('keeps all of the cat on the cards, whatever her size', () => {
    const margin = CAT.edge + CAT.halfWidth;
    expect(clampX(-50, stage)).toBe(margin);
    expect(clampX(5000, stage)).toBe(stage.width - margin);
    expect(clampX(400, stage)).toBe(400);
    expect(clampX(-50, stage, 0.5)).toBe(CAT.edge + CAT.halfWidth * 0.5);
  });

  it('puts her in the middle of cards too narrow for her', () => {
    expect(clampX(3, { width: 60, floor: 10 })).toBe(30);
    expect(clampX(3, { width: 0, floor: 0 })).toBe(0);
  });

  it('draws a smaller cat on a narrow screen', () => {
    expect(catScale(375)).toBe(0.65);
    expect(catScale(759)).toBe(0.65);
    expect(catScale(760)).toBe(0.9);
  });

  it('knows where she is out of sight: past the screen’s edge when measured, else past the layer’s', () => {
    expect(offstage({ ...stage, off: -300 })).toBe(-300);
    expect(offstage(stage)).toBe(-2 * CAT.halfWidth);
    expect(offstage(stage, 0.5)).toBe(-CAT.halfWidth);
  });
});

describe('spotsIn', () => {
  function box(left: number, top: number, size = 20): DOMRect {
    return {
      left,
      top,
      width: size,
      height: size,
      x: left,
      y: top,
      right: left + size,
      bottom: top + size,
      toJSON: () => ({}),
    };
  }

  it('reads the middle of every pixie, in the cat layer’s pixels, and nothing else (the light orbs she leaves alone)', () => {
    document.body.innerHTML =
      '<svg id="scene"><g data-pixie="blue"></g><g class="orb"></g><g data-clearing="blue"></g></svg><svg id="layer"></svg>';
    const scene = document.getElementById('scene') as unknown as SVGSVGElement;
    const layer = document.getElementById('layer') as unknown as SVGSVGElement;
    layer.getBoundingClientRect = () => box(10, 50, 0);
    scene.querySelector('[data-pixie]')!.getBoundingClientRect = () => box(400, 300);
    expect(spotsIn(document, layer)).toEqual([{ id: 'blue', x: 400, y: 260 }]);
    expect(spotsIn(null, layer)).toEqual([]);
    document.body.innerHTML = '';
  });
});

describe('liftFor and inReach', () => {
  it('raises her feet so her front paws come up to the pixie', () => {
    expect(liftFor(blue, stage)).toBe(790 - 700 - CAT.paws.up);
    expect(liftFor(blue, stage, 0.5)).toBe(790 - 700 - CAT.paws.up * 0.5);
  });

  it('jumps twice as high as the first version: up to 340 px at full size', () => {
    expect(CAT.maxLeap).toBe(340);
    const highest = 790 - CAT.paws.up - 340;
    expect(inReach({ ...blue, y: highest }, stage)).toBe(true);
    expect(inReach({ ...blue, y: highest - 1 }, stage)).toBe(false);
    expect(inReach({ ...blue, y: 607 }, stage, 0.5)).toBe(true); // a small cat's best is 170
    expect(inReach({ ...blue, y: 606 }, stage, 0.5)).toBe(false);
  });

  it('goes after nothing past the cards’ ends or below them', () => {
    for (const x of [-40, 5, 995, 1200]) expect(inReach({ ...blue, x }, stage)).toBe(false);
    for (const y of [-20, 790, 800]) expect(inReach({ ...blue, y }, stage)).toBe(false);
    expect(inReach({ ...blue, x: CAT.edge }, stage)).toBe(true);
    expect(inReach({ ...blue, x: stage.width - CAT.edge }, stage)).toBe(true);
  });
});

describe('pickTarget', () => {
  const pixies: Spot[] = [
    { id: 'blue', x: 500, y: 600 },
    { id: 'gold', x: 900, y: 700 },
    { id: 'pink', x: 200, y: 650 },
    { id: 'violet', x: 300, y: 100 }, // far above her best pounce
  ];

  it('picks among the pixies low enough, by the random draw', () => {
    expect(pickTarget(pixies, stage, null, fixed(0))?.id).toBe('blue');
    expect(pickTarget(pixies, stage, null, fixed(0.5))?.id).toBe('gold');
    expect(pickTarget(pixies, stage, null, fixed(0.99))?.id).toBe('pink');
    expect(pickTarget(pixies, stage, null, fixed(1))?.id).toBe('pink');
  });

  it('waits for a pixie to come low enough', () => {
    for (const draw of [0, 0.4, 0.99])
      expect(pickTarget(pixies, stage, null, fixed(draw))?.id).not.toBe('violet');
    expect(pickTarget([pixies[3]], stage, null)).toBeNull();
    expect(pickTarget([], stage, null)).toBeNull();
  });

  it('never goes after the one she just caught while there is another', () => {
    for (const draw of [0, 0.5, 0.99])
      expect(pickTarget(pixies, stage, 'blue', fixed(draw))?.id).not.toBe('blue');
    expect(pickTarget([pixies[0]], stage, 'blue', fixed(0))?.id).toBe('blue');
  });

  it('measures reach by her size', () => {
    expect(pickTarget([pixies[0]], stage, null, fixed(0), 0.5)).toBeNull();
  });
});

describe('driftOf', () => {
  it('measures how fast a pixie drifted between two sightings', () => {
    expect(driftOf({ ...blue, x: 100, y: 100 }, { ...blue, x: 120, y: 90 }, 100)).toEqual({
      x: 0.2,
      y: -0.1,
    });
  });

  it('holds a jump (a scroll or a resize) to the fastest believable drift, and needs time between', () => {
    expect(driftOf({ ...blue, x: 0, y: 0 }, { ...blue, x: 500, y: -500 }, 10)).toEqual({
      x: CAT.maxDrift,
      y: -CAT.maxDrift,
    });
    expect(driftOf(blue, { ...blue, x: 999 }, 0)).toBe(STILL);
  });
});

describe('sitting', () => {
  it('rests after a chase for between the shortest and the longest rest', () => {
    expect(planRest({ x: 300, facing: -1 }, fixed(0))).toEqual({
      kind: 'rest',
      total: CAT.restMin,
      segments: [{ pose: 'sit', ms: CAT.restMin, from: 300, to: 300, lift: 0, facing: -1 }],
    });
    expect(planRest({ x: 300, facing: -1 }, fixed(1)).total).toBe(CAT.restMax);
  });

  it('watches a moment between looks for a pixie low enough', () => {
    expect(planWatch({ x: 300, facing: 1 })).toMatchObject({ kind: 'rest', total: CAT.watch });
  });
});

describe('running on and off', () => {
  const off = { ...stage, off: -300 };

  it('called, dashes in from out of sight to the cards’ left half', () => {
    const enter = planEnter(off, 1, fixed(0));
    expect(enter.kind).toBe('enter');
    expect(enter.segments).toEqual([
      { pose: 'run', ms: (150 + 300) / CAT.speed, from: -300, to: 150, lift: 0, facing: 1 },
    ]);
    expect(planEnter(off, 1, fixed(1)).segments[0].to).toBe(500);
  });

  it('called back while leaving, turns from where she is', () => {
    const back = planEnter(off, 1, fixed(0), 700);
    expect(back.segments[0]).toMatchObject({ from: 700, to: 150, facing: -1, ms: 550 / CAT.speed });
    expect(planEnter(off, 1, fixed(0), 140).segments[0].ms).toBe(CAT.minRun);
  });

  it('sprayed, dashes from where she is to out of sight, facing away', () => {
    expect(planExit({ x: 400, facing: 1 }, off).segments).toEqual([
      { pose: 'run', ms: 700 / CAT.speed, from: 400, to: -300, lift: 0, facing: -1 },
    ]);
    expect(planExit({ x: -280, facing: -1 }, off).segments[0].ms).toBe(CAT.minRun);
  });
});

describe('planApproach', () => {
  it('dashes to where a pounce brings her paws up to the pixie', () => {
    const run = planApproach({ x: 100, facing: -1 }, blue, stage);
    expect(run.kind).toBe('run');
    expect(run.segments).toEqual([
      { pose: 'run', ms: (stop - 100) / CAT.speed, from: 100, to: stop, lift: 0, facing: 1 },
    ]);
  });

  it('runs left, facing left, for a pixie on her left', () => {
    const run = planApproach({ x: 900, facing: 1 }, { ...blue, x: 300 }, stage);
    expect(run.segments[0]).toMatchObject({ from: 900, to: 300 + CAT.paws.ahead + CAT.reach, facing: -1 });
  });

  it('crouches where she is, facing the pixie, when close enough already', () => {
    expect(planApproach({ x: stop + CAT.closeEnough, facing: -1 }, blue, stage)).toEqual(
      planCrouch({ x: stop + CAT.closeEnough, facing: 1 }),
    );
  });

  it('takes at least the shortest run', () => {
    expect(planApproach({ x: stop - 40, facing: 1 }, blue, stage).segments[0].ms).toBe(CAT.minRun);
  });

  it('never runs off the cards: at their end she crouches there', () => {
    const end = stage.width - CAT.edge - CAT.halfWidth;
    expect(planApproach({ x: end, facing: 1 }, { ...blue, x: 900 }, stage)).toEqual(
      planCrouch({ x: end, facing: -1 }),
    );
  });

  it('pounces the way she faces at a pixie straight above, so runs over to make room', () => {
    expect(planApproach({ x: 600, facing: -1 }, blue, stage).segments[0]).toMatchObject({
      to: 600 + CAT.paws.ahead + CAT.reach,
      facing: 1,
    });
  });
});

describe('planLeap', () => {
  it('pounces in an arc whose top brings her paws to the pixie, landing as far past, and catches it', () => {
    const leap = planLeap({ x: stop, facing: 1 }, blue, stage);
    expect(leap.kind).toBe('leap');
    expect(leap.prey).toBe('blue');
    const [s] = leap.segments;
    expect(s).toMatchObject({ pose: 'leap', from: stop, to: top + CAT.reach, facing: 1 });
    expect(s.lift).toBe(liftFor(blue, stage));
    expect(s.ms).toBeCloseTo(200 + 30 * Math.sqrt(s.lift));
  });

  it('leads a drifting pixie: aims where it will be at the top of the pounce', () => {
    const still = planLeap({ x: stop, facing: 1 }, blue, stage);
    const halfway = still.total / 2;
    const [s] = planLeap({ x: stop, facing: 1 }, blue, stage, 1, { x: 0.1, y: -0.05 }).segments;
    const there = { ...blue, x: 600 + 0.1 * halfway, y: 700 - 0.05 * halfway };
    expect(s.lift).toBeCloseTo(liftFor(there, stage));
    expect(s.to).toBeCloseTo(stop + 2 * (there.x - CAT.paws.ahead - stop));
  });

  it('pounces left at a pixie on her left', () => {
    const [s] = planLeap({ x: 392, facing: 1 }, { ...blue, x: 300 }, stage).segments;
    expect(s).toMatchObject({ from: 392, to: 272, facing: -1 });
  });

  it('goes straight up at a pixie just ahead of her, never backwards', () => {
    const [s] = planLeap({ x: 590, facing: 1 }, blue, stage).segments;
    expect(s).toMatchObject({ to: 590, facing: 1 });
  });

  it('pounces at her best at a pixie that drifted out of reach, and a little at one on the cards', () => {
    expect(planLeap({ x: 500, facing: 1 }, { ...blue, y: 100 }, stage).segments[0].lift).toBe(CAT.maxLeap);
    expect(planLeap({ x: 500, facing: 1 }, { ...blue, y: 785 }, stage).segments[0].lift).toBe(CAT.minLeap);
    expect(planLeap({ x: 500, facing: 1 }, { ...blue, y: 100 }, stage, 0.5).segments[0].lift).toBe(
      CAT.maxLeap * 0.5,
    );
  });

  it('lands on the cards', () => {
    const end = stage.width - CAT.edge - CAT.halfWidth;
    expect(planLeap({ x: 900, facing: 1 }, { ...blue, x: 990 }, stage).segments[0].to).toBe(end);
  });
});

describe('planPin, planCrouch and planLanding', () => {
  it('pins the caught pixie a while, crouched, and crouches a moment otherwise', () => {
    expect(planPin({ x: 5, facing: -1 }, 'blue')).toEqual({
      kind: 'pin',
      prey: 'blue',
      total: CAT.pinMs,
      segments: [{ pose: 'crouch', ms: CAT.pinMs, from: 5, to: 5, lift: 0, facing: -1 }],
    });
    expect(planCrouch({ x: 5, facing: 1 })).toMatchObject({ kind: 'crouch', total: CAT.crouch });
    expect(planLanding({ x: 5, facing: 1 })).toMatchObject({ kind: 'land', total: CAT.landing });
  });
});

describe('nextMove', () => {
  const next = (done: Chase, x: number, pixie: Spot | null, runs = 0) =>
    nextMove(done, { x, facing: 1 }, pixie, stage, 1, runs, STILL, fixed(0));
  const rest = planRest({ x: 0, facing: 1 }, fixed(0));

  it('after sitting, goes after a pixie low enough, or watches on', () => {
    expect(next(rest, 100, blue).kind).toBe('run');
    expect(next(rest, stop, blue).kind).toBe('crouch');
    expect(next(rest, 100, null)).toMatchObject({ kind: 'rest', total: CAT.watch });
  });

  it('after a run, crouches if in place, runs again if it drifted, and gives up after a few runs', () => {
    const run = planApproach({ x: 100, facing: 1 }, blue, stage);
    expect(next(run, stop, blue, 1).kind).toBe('crouch');
    expect(next(run, 100, blue, 1).kind).toBe('run');
    expect(next(run, 100, blue, CAT.maxRuns)).toMatchObject({ kind: 'rest', total: CAT.restMin });
    expect(next(run, stop, null, 1).kind).toBe('rest');
  });

  it('after a crouch, pounces at where the pixie is going, or sits if it has gone', () => {
    const crouch = planCrouch({ x: stop, facing: 1 });
    const leap = nextMove(crouch, { x: stop, facing: 1 }, { ...blue, x: 640 }, stage, 1, 1, { x: 0, y: 0 });
    expect(leap).toMatchObject({ kind: 'leap', prey: 'blue' });
    expect(leap.segments[0].to).toBe(stop + 2 * (640 - CAT.paws.ahead - stop));
    expect(next(crouch, stop, null).kind).toBe('rest');
  });

  it('pins what a pounce caught, lands after one that caught nothing, and rests after either', () => {
    const leap = planLeap({ x: stop, facing: 1 }, blue, stage);
    expect(next(leap, 600, null)).toMatchObject({ kind: 'pin', prey: 'blue' });
    expect(next({ ...leap, prey: undefined }, 600, null).kind).toBe('land');
    expect(next(planPin({ x: 0, facing: 1 }, 'blue'), 600, blue).kind).toBe('rest');
    expect(next(planLanding({ x: 0, facing: 1 }), 600, blue).kind).toBe('rest');
  });

  it('watches once she has run in, and is out of sight once she has run off', () => {
    expect(next(planEnter(stage, 1, fixed(0)), 150, blue)).toMatchObject({ kind: 'rest', total: CAT.watch });
    const gone = next(planExit({ x: 400, facing: 1 }, stage), offstage(stage), null);
    expect(gone.segments[0].from).toBe(offstage(stage));
  });
});

describe('frameAt', () => {
  const run = planApproach({ x: 100, facing: 1 }, blue, stage);
  const [segment] = run.segments;

  it('starts where she stands', () => {
    expect(frameAt(run, 0)).toEqual({ x: 100, lift: 0, pose: 'run', facing: 1, done: false });
  });

  it('eases a run: slow, fast, slow, and halfway at the halfway mark', () => {
    const half = frameAt(run, segment.ms * 0.5).x - 100;
    expect(half).toBeCloseTo((segment.to - 100) / 2);
    expect(frameAt(run, segment.ms * 0.25).x - 100).toBeLessThan(half / 2);
    expect(frameAt(run, segment.ms * 0.75).x - 100).toBeGreaterThan(half * 1.5);
  });

  it('pounces in an arc that peaks halfway, over the middle of the jump', () => {
    const leap = planLeap({ x: stop, facing: 1 }, blue, stage);
    const [s] = leap.segments;
    const peak = frameAt(leap, s.ms / 2);
    expect(peak).toMatchObject({ pose: 'leap', facing: 1, done: false });
    expect(peak.lift).toBeCloseTo(s.lift);
    expect(peak.x).toBeCloseTo((s.from + s.to) / 2);
    expect(frameAt(leap, s.ms / 4).lift).toBeCloseTo(s.lift * 0.75);
    expect(frameAt(leap, s.ms)).toMatchObject({ x: s.to, lift: 0, done: true });
  });

  it('is done where the move ends, however long after, and copes with a move of no length', () => {
    expect(frameAt(run, run.total + 5000)).toMatchObject({ x: segment.to, done: true });
    const empty: Chase = {
      kind: 'rest',
      total: 0,
      segments: [{ pose: 'sit', ms: 0, from: 5, to: 5, lift: 0, facing: 1 }],
    };
    expect(frameAt(empty, 0)).toMatchObject({ x: 5, done: true });
  });
});

describe('the catch', () => {
  it('has her front paws at the pixie at the top of the pounce', () => {
    const leap = planLeap({ x: stop, facing: 1 }, blue, stage);
    const peak = frameAt(leap, leap.total / 2);
    const paws = pawsAt(peak, stage);
    expect(paws.x).toBeCloseTo(blue.x);
    expect(paws.y).toBeCloseTo(blue.y);
  });

  it('holds a pinned pixie at her front paw, a little above the card', () => {
    expect(pawsAt({ x: 500, lift: 0, pose: 'crouch', facing: -1 }, stage, 0.5)).toEqual({
      x: 500 - CAT.pin.ahead * 0.5,
      y: 790 - CAT.pin.up * 0.5,
    });
  });

  it('holds the pixie from the top of the pounce, all through the pin, and not otherwise', () => {
    const leap = planLeap({ x: stop, facing: 1 }, blue, stage);
    expect(holding(leap, leap.total / 2 - 1)).toBe(false);
    expect(holding(leap, leap.total / 2)).toBe(true);
    expect(holding({ ...leap, prey: undefined }, leap.total)).toBe(false);
    expect(holding(planPin({ x: 0, facing: 1 }, 'blue'), 0)).toBe(true);
    expect(holding(planApproach({ x: 100, facing: 1 }, blue, stage), 0)).toBe(false);
  });

  it('lets the pixie float home, easing off', () => {
    expect(releaseLeft(-5)).toBe(1);
    expect(releaseLeft(0)).toBe(1);
    expect(releaseLeft(CAT.releaseMs / 2)).toBeCloseTo(0.125);
    expect(releaseLeft(CAT.releaseMs)).toBe(0);
    expect(releaseLeft(CAT.releaseMs * 3)).toBe(0);
  });
});

describe('catTransform', () => {
  it('stands her on the cards, raised by the lift, turned the way she faces', () => {
    expect(catTransform({ x: 120.04, lift: 0, facing: 1 }, 790, 0.9)).toBe(
      'translate(120 790) scale(0.9 0.9)',
    );
    expect(catTransform({ x: 120, lift: 33.33, facing: -1 }, 790, 0.65)).toBe(
      'translate(120 756.7) scale(-0.65 0.65)',
    );
  });
});
