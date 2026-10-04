/**
 * Starts every CSS animation inside `scene` at a random point in its cycle,
 * so nothing moves in lockstep and no two page loads look the same.
 *
 * Elements that carry `data-sync` are kept in step with each other: among
 * them, animations with the same `data-sync` value and the same animation
 * name share one offset. The backdrop uses this to keep each pixie and the
 * clearing it makes in the mist on the same point of the same path.
 * Everything else gets its own offset.
 *
 * The offset is applied by setting the start time (where the timeline's
 * clock is readable) rather than the current time: a seek leaves a
 * compositor-driven animation "pending" until the compositor confirms it,
 * so two animations seeked to the same point can end up a frame or more
 * apart. A shared start time keeps them exactly together.
 *
 * Done through the Web Animations API because the site's Content-Security-
 * Policy allows no inline styles. Browsers without the API (and jsdom in
 * tests) keep the CSS defaults.
 *
 * `random` is injectable so tests can make the draws deterministic.
 */
export function scatterAnimationPhases(scene: Element, random: () => number = Math.random): void {
  if (typeof scene.getAnimations !== 'function') return;
  const shared = new Map<string, number>();
  for (const animation of scene.getAnimations({ subtree: true })) {
    const key = syncKeyOf(animation);
    let offset = key === null ? undefined : shared.get(key);
    if (offset === undefined) {
      offset = random();
      if (key !== null) shared.set(key, offset);
    }
    const seek = offset * durationOf(animation);
    const now = timelineTimeOf(animation);
    if (now === null) animation.currentTime = seek;
    else animation.startTime = now - seek;
  }
}

/** "<data-sync>|<animation name>" for animations that must stay in step, else null. */
function syncKeyOf(animation: Animation): string | null {
  const effect = animation.effect;
  const target = effect && 'target' in effect ? effect.target : null;
  if (!(target instanceof Element)) return null;
  const sync = target.getAttribute('data-sync');
  if (sync === null) return null;
  const name = 'animationName' in animation ? String(animation.animationName) : animation.id;
  return `${sync}|${name}`;
}

function durationOf(animation: Animation): number {
  const duration = animation.effect?.getTiming().duration;
  return typeof duration === 'number' ? duration : 0;
}

/** The timeline's clock in milliseconds, or null where it cannot be read as a number. */
function timelineTimeOf(animation: Animation): number | null {
  const time = animation.timeline?.currentTime;
  return typeof time === 'number' ? time : null;
}
