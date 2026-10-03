import { describe, expect, it } from 'vitest';
import { scatterAnimationPhases } from './animation';

/** jsdom has no Web Animations API; these fakes stand in for the parts used. */
function fakeAnimation(target: Element | null, duration: number | string | undefined) {
  return {
    currentTime: 0,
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

  it('gives both wings of one butterfly the same offset, and other things their own', () => {
    const scene = document.createElement('div');
    const butterfly = document.createElement('div');
    butterfly.setAttribute('data-butterfly', 'morpho');
    const left = document.createElement('div');
    left.setAttribute('data-wing', '');
    const right = document.createElement('div');
    right.setAttribute('data-wing', '');
    const body = document.createElement('div');
    butterfly.append(left, right, body);
    scene.append(butterfly);

    const leftBeat = fakeAnimation(left, 1000);
    const rightBeat = fakeAnimation(right, 1000);
    const bodySway = fakeAnimation(body, 1000);
    const detached = fakeAnimation(null, 1000); // an effect with no element target
    Object.defineProperty(butterfly, 'getAnimations', { value: () => [leftBeat, rightBeat, bodySway] });
    Object.defineProperty(scene, 'getAnimations', { value: () => [leftBeat, rightBeat, bodySway, detached] });

    const draws = [0.2, 0.6, 0.9];
    let i = 0;
    scatterAnimationPhases(scene, () => draws[i++]);

    expect(leftBeat.currentTime).toBe(200);
    expect(rightBeat.currentTime).toBe(200);
    expect(bodySway.currentTime).toBe(600);
    expect(detached.currentTime).toBe(900);
  });
});
