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
  // /stories and /stories/:id render their "out of reach" state here: jsdom
  // has no backend, and a fetch to a relative address fails. The loaded
  // states are checked by the pages' own tests.
  for (const path of [
    '/',
    '/about',
    '/stories',
    '/stories/7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f',
    '/rhymes',
    '/no-such-page',
  ]) {
    it(`${path} has no axe violations`, async () => {
      expect(await violationsAt(path)).toEqual([]);
    });
  }
});
