/**
 * Starts every CSS animation inside `scene` at a random point in its cycle,
 * so nothing moves in lockstep and no two page loads look the same.
 *
 * Elements marked `data-butterfly` are treated as one creature: the
 * animations on their `data-wing` descendants share a single offset, so a
 * butterfly's two wings still beat together. Everything else gets its own.
 *
 * Done through the Web Animations API because the site's Content-Security-
 * Policy allows no inline styles. Browsers without the API (and jsdom in
 * tests) keep the CSS defaults.
 *
 * `random` is injectable so tests can make the draws deterministic.
 */
export function scatterAnimationPhases(scene: Element, random: () => number = Math.random): void {
  if (typeof scene.getAnimations !== 'function') return;
  const wingBeats = new Set<Animation>();
  for (const butterfly of scene.querySelectorAll('[data-butterfly]')) {
    const beats = butterfly.getAnimations({ subtree: true }).filter(isWingBeat);
    const offset = random();
    for (const beat of beats) {
      wingBeats.add(beat);
      beat.currentTime = offset * durationOf(beat);
    }
  }
  for (const animation of scene.getAnimations({ subtree: true })) {
    if (!wingBeats.has(animation)) animation.currentTime = random() * durationOf(animation);
  }
}

function isWingBeat(animation: Animation): boolean {
  const effect = animation.effect;
  const target = effect && 'target' in effect ? effect.target : null;
  return target instanceof Element && target.hasAttribute('data-wing');
}

function durationOf(animation: Animation): number {
  const duration = animation.effect?.getTiming().duration;
  return typeof duration === 'number' ? duration : 0;
}
