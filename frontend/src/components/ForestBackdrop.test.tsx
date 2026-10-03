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

  it('lays the mist, pixie lights and butterflies over the photo, anchored to the bottom', () => {
    const { container } = render(<ForestBackdrop />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('viewBox', '0 0 1440 900');
    expect(svg).toHaveAttribute('preserveAspectRatio', 'xMidYMax slice');
    expect(container.querySelectorAll('[class*="orb"]')).toHaveLength(17);
    expect(container.querySelectorAll('[data-butterfly]')).toHaveLength(8);
    expect(container.querySelectorAll('rect[fill^="url("]')).toHaveLength(2);
  });

  it('always has at least three blue butterflies, in different shades, where phones can see them', () => {
    // Rick: "make there always be at least 3 (different shades) blue butterflies".
    const { container } = render(<ForestBackdrop />);
    const blues = [...container.querySelectorAll<SVGGElement>('[data-butterfly]')].filter((b) =>
      ['morpho', 'azure', 'indigo'].includes(b.getAttribute('data-butterfly')!),
    );
    const inBand = blues.filter((b) => {
      const x = Number(/translate\((-?[\d.]+)/.exec(b.getAttribute('transform')!)![1]);
      return x >= 510 && x <= 930;
    });
    expect(new Set(inBand.map((b) => b.getAttribute('data-butterfly'))).size).toBeGreaterThanOrEqual(3);
    // And the three shades really differ: their gradients start from different colours.
    const innerStops = ['morpho', 'azure', 'indigo'].map((kind) =>
      container.querySelector(`#bl-wing-${kind} stop`)!.getAttribute('stop-color'),
    );
    expect(new Set(innerStops).size).toBe(3);
  });

  it('gives the butterflies more than one species, heading and tempo, so none move alike', () => {
    const { container } = render(<ForestBackdrop />);
    const butterflies = [...container.querySelectorAll<SVGGElement>('[data-butterfly]')];
    const kinds = new Set(butterflies.map((b) => b.getAttribute('data-butterfly')));
    expect(kinds).toEqual(new Set(['morpho', 'azure', 'indigo', 'hazel', 'autumn', 'maple']));
    const headings = butterflies.map((b) => /rotate\((-?[\d.]+)\)/.exec(b.getAttribute('transform')!)![1]);
    expect(new Set(headings).size).toBe(butterflies.length);
    const beats = butterflies.map((b) => b.getAttribute('class'));
    expect(new Set(beats).size).toBe(butterflies.length);
    for (const b of butterflies) {
      expect(b.querySelectorAll('[data-wing]')).toHaveLength(2);
      // Both wings use the species' own gradient.
      const fills = new Set(
        [...b.querySelectorAll('[data-wing] path[fill]')].map((p) => p.getAttribute('fill')),
      );
      expect(fills).toEqual(new Set([`url(#bl-wing-${b.getAttribute('data-butterfly')})`]));
    }
  });

  it('starts every animation at a random point, with a butterfly’s two wings sharing one', () => {
    const { container } = render(<ForestBackdrop />);
    const svg = container.querySelector('svg')!;
    // jsdom has no Web Animations API: fake just enough of it.
    const fakes: Array<{ anim: Animation; target: Element }> = [];
    const makeAnimation = (target: Element, duration: number) => {
      const anim = {
        currentTime: 0,
        effect: { target, getTiming: () => ({ duration }) },
      } as unknown as Animation;
      fakes.push({ anim, target });
      return anim;
    };
    const wings = [...svg.querySelectorAll('[data-wing]')].map((w) => makeAnimation(w, 1000));
    const others = [...svg.querySelectorAll('[class*="orb"]')].map((o) => makeAnimation(o, 500));
    const all = [...wings, ...others];
    const within = (root: Element) =>
      fakes.filter((f) => root === f.target || root.contains(f.target)).map((f) => f.anim);
    Object.defineProperty(svg, 'getAnimations', { value: () => all, configurable: true });
    for (const b of svg.querySelectorAll('[data-butterfly]')) {
      Object.defineProperty(b, 'getAnimations', { value: () => within(b), configurable: true });
    }

    const draws = [
      0.25, 0.5, 0.75, 0.1, 0.9, 0.3, 0.6, 0.2, 0.4, 0.8, 0.05, 0.95, 0.35, 0.65, 0.15, 0.85, 0.45, 0.55, 0.7,
      0.3, 0.1, 0.9, 0.2,
    ];
    let i = 0;
    scatterAnimationPhases(svg, () => draws[i++ % draws.length]);

    // Each butterfly's two wings got the same offset, scaled to the wing beat's duration.
    for (const b of svg.querySelectorAll('[data-butterfly]')) {
      const [l, r] = within(b).map((a) => a.currentTime);
      expect(l).toBe(r);
      expect(l).toBeGreaterThan(0);
    }
    // Every light got its own offset, scaled to its own duration.
    const lightTimes = others.map((a) => Number(a.currentTime));
    for (const t of lightTimes) {
      expect(t).toBeGreaterThan(0);
      expect(t).toBeLessThanOrEqual(500);
    }
    expect(new Set(lightTimes).size).toBeGreaterThan(1);
  });

  it('leaves the CSS defaults alone where the Web Animations API is missing', () => {
    const { container } = render(<ForestBackdrop />);
    const svg = container.querySelector('svg')!;
    expect(() => scatterAnimationPhases(svg, () => 0.5)).not.toThrow();
  });

  it('keeps most of the pixie lights inside the band phones can see', () => {
    const { container } = render(<ForestBackdrop />);
    const xs = [...container.querySelectorAll('[class*="orb"]')].map((g) =>
      Number(/translate\((-?[\d.]+)/.exec(g.getAttribute('transform') ?? '')![1]),
    );
    expect(xs.filter((x) => x >= 510 && x <= 930).length).toBeGreaterThanOrEqual(6);
  });

  it('uses only the filters and gradients it declares', () => {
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
  });
});
