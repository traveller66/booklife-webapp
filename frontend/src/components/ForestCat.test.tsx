import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAT } from '../lib/cat';
import { ForestCat } from './ForestCat';

function box(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    x: left,
    y: top,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  };
}

/** The forest's blue pixie, in its hold group, and Tesni's layer above the cards. */
function Forest({ out }: { out: boolean }) {
  return (
    <>
      <svg data-scene="">
        <g data-hold="blue">
          <g data-pixie="blue" />
        </g>
      </svg>
      <ForestCat out={out} />
    </>
  );
}

const catOf = (container: HTMLElement) => container.querySelector('[data-cat] > g')!;
const xOf = (g: Element) => Number(/translate\(([-\d.]+)/.exec(g.getAttribute('transform') ?? '')?.[1]);
/** Where the pixie's hold group has been moved, if anywhere (it lives in the forest, not in the cat's layer). */
const held = () => document.querySelector('[data-hold]')?.getAttribute('transform') ?? null;

describe('ForestCat', () => {
  let layerWidth: number;
  let frames: FrameRequestCallback[];
  let now: number;

  beforeEach(() => {
    layerWidth = 1000;
    frames = [];
    now = 0;
    // The layer is 400 px tall, so the cards' top edge is at 400; the blue pixie hangs at (600, 300),
    // moved by its hold group's translate (the forest's units are pixels here).
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.hasAttribute('data-cat')) return box(0, 0, layerWidth, 400);
      if (this.getAttribute('data-pixie') === 'blue') {
        const moved = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(
          this.parentElement?.getAttribute('transform') ?? '',
        );
        return box(590 + Number(moved?.[1] ?? 0), 290 + Number(moved?.[2] ?? 0), 20, 20);
      }
      return box(0, 0, 0, 0);
    });
    Object.defineProperty(SVGSVGElement.prototype, 'getScreenCTM', {
      configurable: true,
      value: () => ({ a: 1, d: 1 }),
    });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(window, 'matchMedia');
    Reflect.deleteProperty(SVGSVGElement.prototype, 'getScreenCTM');
  });

  /** Runs up to `count` frames, `ms` apart, noting the cat's pose and whether a pixie is held after each. */
  function step(container: HTMLElement, count: number, ms = 50) {
    const poses: string[] = [];
    const holds: (string | null)[] = [];
    for (let i = 0; i < count; i += 1) {
      const next = frames.shift();
      if (!next) break;
      now += ms;
      next(now);
      poses.push(catOf(container).getAttribute('data-pose')!);
      holds.push(held());
    }
    return { poses, holds };
  }

  it('is a decorative layer: hidden from assistive technology, unfocusable, moved without inline styles', () => {
    const { container } = render(<Forest out={false} />);
    const layer = container.querySelector('[data-cat]')!;
    expect(layer).toHaveAttribute('aria-hidden', 'true');
    expect(layer).toHaveAttribute('focusable', 'false');
    expect(container.querySelectorAll('[style]')).toHaveLength(0);
    expect(layer.querySelectorAll('defs linearGradient, defs radialGradient')).toHaveLength(3);
    expect(catOf(container).querySelector(':scope > g')!.children).toHaveLength(4); // sit, run, crouch, leap
  });

  it('is away, out of sight and still, until called', () => {
    const { container } = render(<Forest out={false} />);
    expect(catOf(container)).toHaveAttribute('visibility', 'hidden');
    expect(window.requestAnimationFrame).not.toHaveBeenCalled();
  });

  it('called, runs in from past the left edge of the screen, and watches', () => {
    const { container, rerender } = render(<Forest out={false} />);
    rerender(<Forest out />);
    expect(catOf(container)).not.toHaveAttribute('visibility');
    step(container, 1, 0);
    expect(catOf(container)).toHaveAttribute('data-pose', 'run');
    expect(xOf(catOf(container))).toBe(-2 * 36); // the layer's left edge is the screen's here
    const { poses } = step(container, 12);
    expect(poses.at(-1)).toBe('sit');
    expect(xOf(catOf(container))).toBe(150); // 15% of the way along, by the random draw
  });

  it('catches a pixie low enough: dashes under it, crouches, pounces, pins it, and lets it float home', () => {
    const { container } = render(<Forest out />);
    const { poses, holds } = step(container, 160);
    const order = poses.filter((p, i) => p !== poses[i - 1]);
    expect(order.slice(0, 6)).toEqual(['run', 'sit', 'run', 'crouch', 'leap', 'crouch']);
    // Caught at the top of the pounce: the pixie and its clearing moved off their path to her paws.
    const firstHeld = holds.findIndex((h) => h !== null);
    expect(poses[firstHeld]).toBe('leap');
    // Let go after the pin, floating home, and home again while she sits.
    const home = holds.indexOf(null, firstHeld);
    expect(home).toBeGreaterThan(firstHeld);
    expect(poses[home]).toBe('sit');
  });

  it('pulls the pixie down to her paws on the card while she pins it', () => {
    const { container } = render(<Forest out />);
    const { poses, holds } = step(container, 160);
    const pinned = poses.findIndex((p, i) => p === 'crouch' && holds[i] !== null);
    expect(pinned).toBeGreaterThan(0);
    const [dx, dy] = /translate\(([-\d.]+) ([-\d.]+)\)/
      .exec(holds[pinned + 10]!)!
      .slice(1)
      .map(Number);
    expect(dy).toBeGreaterThan(50); // pulled well down from where it hung
    expect(Math.abs(dx)).toBeLessThan(120);
  });

  it('sprayed while sitting, runs off to the left at once and is out of sight', () => {
    const { container, rerender } = render(<Forest out />);
    step(container, 14); // in, and watching
    rerender(<Forest out={false} />);
    const { poses } = step(container, 2);
    expect(poses).toEqual(['run', 'run']);
    expect(catOf(container).getAttribute('transform')).toMatch(/scale\(-0\.9 0\.9\)/); // facing away, left
    step(container, 40);
    expect(catOf(container)).toHaveAttribute('visibility', 'hidden');
    expect(frames).toHaveLength(0); // and still
  });

  it('sprayed mid-chase, finishes the move first; called back while leaving, comes back', () => {
    const { container, rerender } = render(<Forest out />);
    let poses: string[] = [];
    while (!poses.includes('crouch')) poses = step(container, 1).poses;
    rerender(<Forest out={false} />);
    expect(step(container, 1).poses).toEqual(['crouch']); // the crouch is finished, not cut short
    while (catOf(container).getAttribute('transform')?.includes('scale(0.9')) step(container, 1);
    rerender(<Forest out />);
    const { poses: back } = step(container, 40);
    expect(back[0]).toBe('run');
    expect(back).toContain('sit'); // back on her spot, watching (and soon hunting again), not gone
    expect(catOf(container)).not.toHaveAttribute('visibility');
  });

  it('measures the cards again when the screen is resized', () => {
    const { container } = render(<Forest out />);
    step(container, 14);
    layerWidth = 200;
    window.dispatchEvent(new Event('resize'));
    step(container, 1);
    expect(xOf(catOf(container))).toBeLessThanOrEqual(200 - CAT.edge);
  });

  it('stops her frames and her resize listener when she goes, and puts a caught pixie back', () => {
    const removed = vi.spyOn(window, 'removeEventListener');
    // The forest stays when she goes (it is the page's backdrop), so it is rendered apart.
    render(
      <svg>
        <g data-hold="blue">
          <g data-pixie="blue" />
        </g>
      </svg>,
    );
    const { container, unmount } = render(<ForestCat out />);
    let holds: (string | null)[] = [];
    while (!holds.some((h) => h !== null)) holds = step(container, 1).holds;
    const pixieHold = document.querySelector('[data-hold]')!;
    expect(pixieHold).toHaveAttribute('transform');
    unmount();
    expect(window.cancelAnimationFrame).toHaveBeenCalled();
    expect(removed).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(pixieHold).not.toHaveAttribute('transform');
  });

  it('counts a long pause in the frames as one short step', () => {
    const { container } = render(<Forest out />);
    step(container, 1, 0);
    step(container, 1, 60_000);
    expect(catOf(container)).toHaveAttribute('data-pose', 'run'); // still on her way in
  });

  it('just sits there while called, for people who prefer reduced motion', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }),
    });
    const { container, rerender } = render(<Forest out={false} />);
    expect(catOf(container)).toHaveAttribute('visibility', 'hidden');
    rerender(<Forest out />);
    expect(catOf(container)).not.toHaveAttribute('visibility');
    expect(catOf(container)).toHaveAttribute('data-pose', 'sit');
    expect(catOf(container)).toHaveAttribute('transform', 'translate(250 400) scale(0.9 0.9)');
    rerender(<Forest out={false} />);
    expect(catOf(container)).toHaveAttribute('visibility', 'hidden');
    expect(window.requestAnimationFrame).not.toHaveBeenCalled();
  });

  it('chases when motion is welcome', () => {
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false }) });
    render(<Forest out />);
    expect(window.requestAnimationFrame).toHaveBeenCalled();
  });

  it('just sits there where the browser has no animation frames', () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    const { container } = render(<Forest out />);
    expect(catOf(container)).toHaveAttribute('data-pose', 'sit');
    expect(catOf(container)).not.toHaveAttribute('visibility');
  });

  it('cannot move a pixie it cannot measure, and chases on all the same', () => {
    Reflect.deleteProperty(SVGSVGElement.prototype, 'getScreenCTM');
    const { container } = render(<Forest out />);
    const { poses, holds } = step(container, 160);
    expect(poses).toContain('leap');
    expect(holds.every((h) => h === null)).toBe(true);
  });
});
