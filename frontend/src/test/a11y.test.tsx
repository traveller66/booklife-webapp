import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { renderAt } from './render';

/**
 * Every page is checked against axe-core's WCAG rules. jsdom has no layout
 * engine, so colour contrast can't be measured here; that rule is covered by
 * the browser checks instead.
 */
async function violationsAt(path: string) {
  const { container } = renderAt(path);
  const results = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false } },
  });
  return results.violations.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join('; ')})`,
  );
}

describe('accessibility', () => {
  // /stories, /stories/:id, /characters, the worlds pages and a profile render their "out of
  // reach" state here: jsdom
  // has no backend, and a fetch to a relative address fails. The loaded
  // states are checked by the pages' own tests.
  for (const path of [
    '/',
    '/about',
    '/stories',
    '/stories/7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f',
    '/stories/7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f/manuscript',
    '/stories/7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f/corkboard',
    '/stories/7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f/corkboard?by=pov',
    '/stories/7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f/beats',
    '/stories/7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f/write/5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f',
    '/stories/7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f/characters/5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f',
    '/characters',
    '/worlds',
    '/worlds/3c9e1f2a-4b5d-4e6f-8a7b-9c0d1e2f3a4b',
    '/worlds/3c9e1f2a-4b5d-4e6f-8a7b-9c0d1e2f3a4b/entries/8d1e2f3a-4b5c-4d6e-9f0a-1b2c3d4e5f6a',
    '/notebook',
    '/notebook/2c4e6a8b-1d3f-4a5b-8c7d-9e0f1a2b3c4d',
    '/art',
    '/art/6b1d2c3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e',
    '/sign-in',
    '/join',
    '/reset',
    '/family',
    '/no-such-page',
  ]) {
    it(`${path} has no axe violations`, async () => {
      expect(await violationsAt(path)).toEqual([]);
    });
  }
});
