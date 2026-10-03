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
  for (const path of ['/', '/about', '/stories', '/rhymes', '/no-such-page']) {
    it(`${path} has no axe violations`, async () => {
      expect(await violationsAt(path)).toEqual([]);
    });
  }
});
