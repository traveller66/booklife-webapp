import { render } from '@testing-library/react';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FOREST_DIR, forestPhotos } from '../content/forest-images';
import { scatterAnimationPhases } from '../lib/animation';
import { ForestBackdrop, PHONE_MEDIA } from './ForestBackdrop';

const publicDir = join(__dirname, '..', '..', 'public');

describe('ForestBackdrop', () => {
  it('is purely decorative: hidden from assistive technology, empty alt text, nothing focusable', () => {
    const { container } = render(<ForestBackdrop />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    for (const img of container.querySelectorAll('img')) expect(img).toHaveAttribute('alt', '');
    expect(container.querySelector('svg')).toHaveAttribute('focusable', 'false');
    expect(container.querySelectorAll('a, button, input, [tabindex]')).toHaveLength(0);
  });

  it('serves the tall photo to phones and the wide one to everything else, in AVIF then WebP', () => {
    const { container } = render(<ForestBackdrop />);
    const sources = [...container.querySelectorAll('picture source')];
    expect(sources.map((s) => [s.getAttribute('media'), s.getAttribute('type')])).toEqual([
      [PHONE_MEDIA, 'image/avif'],
      [PHONE_MEDIA, 'image/webp'],
      [null, 'image/avif'],
      [null, 'image/webp'],
    ]);
    for (const source of sources) expect(source).toHaveAttribute('sizes', '100vw');
  });

  it('points every srcset entry and the fallback at a file that is actually in public/forest', () => {
    const { container } = render(<ForestBackdrop />);
    const urls = [...container.querySelectorAll('picture source')]
      .flatMap((s) => (s.getAttribute('srcset') ?? '').split(',').map((part) => part.trim().split(' ')[0]))
      .concat(container.querySelector('picture img')!.getAttribute('src')!);
    expect(urls.length).toBeGreaterThanOrEqual(13);
    for (const url of urls) {
      expect(url, url).toMatch(new RegExp(`^${FOREST_DIR}[a-z]+-\\d+\\.(avif|webp)$`));
      expect(existsSync(join(publicDir, url)), url).toBe(true);
    }
  });

  it('gives the real photo priority and lets it decode off the main thread', () => {
    const { container } = render(<ForestBackdrop />);
    const img = container.querySelector('picture img')!;
    expect(img).toHaveAttribute('decoding', 'async');
    expect(img).toHaveAttribute('fetchpriority', 'high');
  });

  it('paints a tiny inline placeholder for each photo while the real one loads', () => {
    const { container } = render(<ForestBackdrop />);
    const placeholders = [...container.querySelectorAll('img')].filter((img) =>
      img.getAttribute('src')!.startsWith('data:image/webp;base64,'),
    );
    expect(placeholders).toHaveLength(forestPhotos.length);
    for (const img of placeholders) expect(img.getAttribute('src')!.length).toBeLessThan(2000);
  });

  it('lays the sunrise grade, the mist, the lights and the pixies over the photo, anchored to the bottom', () => {
    const { container } = render(<ForestBackdrop />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('viewBox', '0 0 1440 900');
    expect(svg).toHaveAttribute('preserveAspectRatio', 'xMidYMax slice');
    expect(container.querySelectorAll('[class*="sunrise"]')).toHaveLength(1);
    expect(container.querySelectorAll('[class*="wash"]')).toHaveLength(1);
    expect(container.querySelectorAll('rect[fill^="url("]')).toHaveLength(2);
    expect(container.querySelectorAll('[class*="orb"]')).toHaveLength(26);
    expect(container.querySelectorAll('[data-pixie]')).toHaveLength(3);
  });

  it('spreads the pixies across the scene, keeping the blue one where phones can see it', () => {
    const { container } = render(<ForestBackdrop />);
    const pixies = [...container.querySelectorAll<SVGGElement>('[data-pixie]')];
    expect(new Set(pixies.map((p) => p.getAttribute('data-pixie')))).toEqual(
      new Set(['blue', 'gold', 'pink']),
    );
    const xOf = (p: Element) =>
      Number(/translate\((-?[\d.]+)/.exec(p.querySelector('g')!.getAttribute('transform')!)![1]);
    const xs = pixies.map(xOf);
    expect(Math.min(...xs)).toBeLessThan(510);
    expect(Math.max(...xs)).toBeGreaterThan(930);
    const blue = xOf(pixies.find((p) => p.getAttribute('data-pixie') === 'blue')!);
    expect(blue).toBeGreaterThanOrEqual(510);
    expect(blue).toBeLessThanOrEqual(930);
    // Each pixie is a glow, a core and three twirling sparkles.
    for (const p of pixies) {
      expect(p.querySelectorAll('circle')).toHaveLength(3);
      expect(p.querySelectorAll('[class*="sparkle"]')).toHaveLength(3);
    }
  });

  it('clears the mist around each pixie with a clearing that moves in step with it', () => {
    const { container } = render(<ForestBackdrop />);
    const misted = container.querySelector('g[mask="url(#bl-clearing)"]')!;
    expect(misted).not.toBeNull();
    expect(misted.querySelectorAll('ellipse, rect')).toHaveLength(3); // fog bank + two bands
    const mask = container.querySelector('mask#bl-clearing')!;
    expect(mask).toHaveAttribute('maskUnits', 'userSpaceOnUse');
    const clearings = [...mask.querySelectorAll('[data-clearing]')];
    expect(clearings).toHaveLength(3);
    for (const clearing of clearings) {
      const pixie = container.querySelector(`[data-pixie="${clearing.getAttribute('data-clearing')}"]`)!;
      const [innerClearing, innerPixie] = [clearing.querySelector('g')!, pixie.querySelector('g')!];
      // Same path, same place, same rhythm, same sync key: the fog opens where the pixie is.
      expect(clearing.getAttribute('class')).toBe(pixie.getAttribute('class'));
      expect(clearing.getAttribute('data-sync')).toBe(pixie.getAttribute('data-sync'));
      expect(innerClearing.getAttribute('transform')).toBe(innerPixie.getAttribute('transform'));
      expect(innerClearing.getAttribute('class')).toBe(innerPixie.getAttribute('class'));
      expect(innerClearing.getAttribute('data-sync')).toBe(innerPixie.getAttribute('data-sync'));
      expect(innerClearing.querySelector('circle')).toHaveAttribute('fill', 'url(#bl-clear)');
    }
  });

  it('keeps most of the lights inside the band phones can see', () => {
    const { container } = render(<ForestBackdrop />);
    const xs = [...container.querySelectorAll('[class*="orb"]')].map((g) =>
      Number(/translate\((-?[\d.]+)/.exec(g.getAttribute('transform') ?? '')![1]),
    );
    expect(xs.filter((x) => x >= 510 && x <= 930).length).toBeGreaterThanOrEqual(6);
  });

  it('starts every animation at a random point on mount, where the Web Animations API exists', () => {
    const { container } = render(<ForestBackdrop />);
    const svg = container.querySelector('svg')!;
    const fakes: Array<{ currentTime: number }> = [];
    const makeAnimation = (target: Element, duration: number) => {
      const anim = { currentTime: 0, effect: { target, getTiming: () => ({ duration }) } };
      fakes.push(anim);
      return anim as unknown as Animation;
    };
    const all = [...svg.querySelectorAll('[class*="orb"], [data-pixie]')].map((el) =>
      makeAnimation(el, 1000),
    );
    Object.defineProperty(svg, 'getAnimations', { value: () => all, configurable: true });
    let i = 0;
    scatterAnimationPhases(svg, () => ((i++ % 9) + 1) / 10);
    for (const anim of fakes) {
      expect(anim.currentTime).toBeGreaterThan(0);
      expect(anim.currentTime).toBeLessThanOrEqual(1000);
    }
    expect(new Set(fakes.map((a) => a.currentTime)).size).toBeGreaterThan(1);
  });

  it('leaves the CSS defaults alone where the Web Animations API is missing', () => {
    const { container } = render(<ForestBackdrop />);
    const svg = container.querySelector('svg')!;
    expect(() => scatterAnimationPhases(svg, () => 0.5)).not.toThrow();
  });

  it('uses only the filters, gradients and masks it declares', () => {
    const { container } = render(<ForestBackdrop />);
    const filters = new Set([...container.querySelectorAll('filter')].map((f) => f.id));
    for (const el of container.querySelectorAll('[filter]')) {
      expect(filters).toContain(/url\(#(.+)\)/.exec(el.getAttribute('filter')!)![1]);
    }
    const gradients = new Set(
      [...container.querySelectorAll('linearGradient, radialGradient')].map((g) => g.id),
    );
    for (const el of container.querySelectorAll('[fill^="url("]')) {
      expect(gradients).toContain(/url\(#(.+)\)/.exec(el.getAttribute('fill')!)![1]);
    }
    const masks = new Set([...container.querySelectorAll('mask')].map((m) => m.id));
    for (const el of container.querySelectorAll('[mask]')) {
      expect(masks).toContain(/url\(#(.+)\)/.exec(el.getAttribute('mask')!)![1]);
    }
  });
});
