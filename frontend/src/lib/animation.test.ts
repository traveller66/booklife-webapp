import { describe, expect, it } from 'vitest';
import { scatterAnimationPhases } from './animation';

/**
 * jsdom has no Web Animations API; these fakes stand in for the parts used.
 * Without a readable timeline clock the scatter seeks `currentTime`; with
 * one (`timelineNow`) it sets `startTime` instead.
 */
function fakeAnimation(
  target: Element | null,
  duration: number | string | undefined,
  name?: string,
  timelineNow?: number,
) {
  return {
    currentTime: 0,
    startTime: 0,
    id: '',
    ...(name === undefined ? {} : { animationName: name }),
    timeline: timelineNow === undefined ? null : { currentTime: timelineNow },
    effect: target === undefined ? null : { target, getTiming: () => ({ duration }) },
  } as unknown as Animation;
}

function sceneWith(animations: Animation[]) {
  const scene = document.createElement('div');
  Object.defineProperty(scene, 'getAnimations', { value: () => animations });
  return scene;
}

describe('scatterAnimationPhases', () => {
  it('does nothing where the Web Animations API is missing', () => {
    const scene = document.createElement('div');
    expect(() => scatterAnimationPhases(scene, () => 0.5)).not.toThrow();
  });

  it('moves each animation to a random point in its own cycle', () => {
    const a = fakeAnimation(document.createElement('div'), 1000);
    const b = fakeAnimation(document.createElement('div'), 200);
    const draws = [0.25, 0.5];
    let i = 0;
    scatterAnimationPhases(sceneWith([a, b]), () => draws[i++]);
    expect(a.currentTime).toBe(250);
    expect(b.currentTime).toBe(100);
  });

  it('treats an unknown duration ("auto", or no effect) as zero rather than NaN', () => {
    const auto = fakeAnimation(document.createElement('div'), 'auto');
    const bare = { currentTime: 0, effect: null } as unknown as Animation;
    scatterAnimationPhases(sceneWith([auto, bare]), () => 0.7);
    expect(auto.currentTime).toBe(0);
    expect(bare.currentTime).toBe(0);
  });

  it('keeps animations that share a data-sync value and a name in step, and all else apart', () => {
    const synced = (sync: string) => {
      const el = document.createElement('div');
      el.setAttribute('data-sync', sync);
      return el;
    };
    const pixieWander = fakeAnimation(synced('blue'), 1000, 'wanderA');
    const clearingWander = fakeAnimation(synced('blue'), 1000, 'wanderA');
    const pixieBreathe = fakeAnimation(synced('blue'), 400, 'breathe'); // same sync, other name
    const otherPixie = fakeAnimation(synced('gold'), 1000, 'wanderA'); // same name, other sync
    const loner = fakeAnimation(document.createElement('div'), 1000, 'wanderA'); // no sync at all
    const detached = fakeAnimation(null, 1000); // an effect with no element target
    const draws = [0.2, 0.4, 0.6, 0.8, 0.9];
    let i = 0;
    scatterAnimationPhases(
      sceneWith([pixieWander, clearingWander, pixieBreathe, otherPixie, loner, detached]),
      () => draws[i++],
    );
    expect(pixieWander.currentTime).toBe(200);
    expect(clearingWander.currentTime).toBe(200);
    expect(pixieBreathe.currentTime).toBe(160);
    expect(otherPixie.currentTime).toBe(600);
    expect(loner.currentTime).toBe(800);
    expect(detached.currentTime).toBe(900);
  });

  it('sets a start time, not a seek, where the timeline clock can be read', () => {
    const el = document.createElement('div');
    el.setAttribute('data-sync', 'blue');
    const pixie = fakeAnimation(el, 1000, 'wanderA', 5000);
    const clearing = fakeAnimation(el, 1000, 'wanderA', 5000);
    const loner = fakeAnimation(document.createElement('div'), 2000, 'floatA', 5000);
    const draws = [0.25, 0.5];
    let i = 0;
    scatterAnimationPhases(sceneWith([pixie, clearing, loner]), () => draws[i++]);
    expect(pixie.startTime).toBe(4750); // 5000 - 0.25 * 1000
    expect(clearing.startTime).toBe(4750); // exactly the same clock, so exactly in step
    expect(loner.startTime).toBe(4000); // 5000 - 0.5 * 2000
    for (const a of [pixie, clearing, loner]) expect(a.currentTime).toBe(0); // untouched
  });

  it('falls back to the animation id as the name where it is not a CSS animation', () => {
    const el = document.createElement('div');
    el.setAttribute('data-sync', 'blue');
    const a = fakeAnimation(el, 1000);
    const b = fakeAnimation(el, 1000);
    const draws = [0.3, 0.7];
    let i = 0;
    scatterAnimationPhases(sceneWith([a, b]), () => draws[i++]);
    expect(a.currentTime).toBe(300);
    expect(b.currentTime).toBe(300);
  });
});
