import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/**
 * axe-core against the real rendered pages, on a phone and on a desktop.
 * Unlike the jsdom tests, this one has a layout engine, so colour contrast
 * is measured for real here.
 */
for (const path of ['/', '/about', '/stories', '/worlds', '/goals', '/notebook', '/art', '/no-such-page']) {
  test(`${path} has no accessibility violations, colour contrast included`, async ({ page }) => {
    test.slow(); // axe on a whole page, on a phone too, while the rest of the suite runs alongside
    await page.goto(path);
    await page.locator('picture img').evaluate((el: HTMLImageElement) => el.decode().catch(() => undefined));
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const violations = results.violations.map(
      (v) => `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.map((n) => n.target.join(' ')).join('\n  ')}`,
    );
    expect(violations).toEqual([]);
  });
}
