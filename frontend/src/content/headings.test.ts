import { describe, expect, it } from 'vitest';
import { titleCase } from '../lib/text';
import { acts, beats } from './beats';
import {
  about,
  art,
  auth,
  celebrations,
  characters,
  editor,
  exports,
  goals,
  home,
  notebook,
  primaryNav,
  relationships,
  roadmap,
  stories,
  tools,
  worlds,
} from './site';

/**
 * Rick's rule from 2026-10-04: every title and heading in the app is in
 * title case, with only the small words (a, the, of, and…) left lower-case.
 * The words are content, so the rule is held here, on the content, and a
 * new heading that breaks it fails this test rather than the eye.
 */

/** Every string under `heading`, `headline`, `eyebrow`, `name` or `back` keys, or any key ending in `Heading`, however deep. */
function headingsIn(value: unknown, path = ''): Array<[string, string]> {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) => {
    const here = path ? `${path}.${key}` : key;
    if (
      typeof child === 'string' &&
      (/^(heading|headline|eyebrow|name|back)$/.test(key) || /Heading$/.test(key))
    )
      return [[here, child]];
    return headingsIn(child, here);
  });
}

describe('every title and heading is in title case', () => {
  const found = [
    ...headingsIn({
      stories,
      characters,
      relationships,
      editor,
      home,
      about,
      worlds,
      goals,
      notebook,
      art,
      auth,
      exports,
      celebrations,
    }),
    ...headingsIn({ tools, roadmap, acts }),
    ...beats.map((beat): [string, string] => [`beats.${beat.key}.name`, beat.name]),
    ...home.journey.map((step, i): [string, string] => [`home.journey[${i}].title`, step.title]),
    ...primaryNav.map((link): [string, string] => [`nav.${link.to}`, link.label]),
    ...Object.entries(editor.nav)
      .filter(([key]) => key !== 'label')
      .map(([key, label]): [string, string] => [`editor.nav.${key}`, label]),
  ];

  it('finds the headings', () => {
    expect(found.length).toBeGreaterThan(40);
    expect(found.map(([path]) => path)).toContain('stories.heading');
    expect(found.map(([path]) => path)).toContain('editor.beats.heading');
    expect(found.map(([path]) => path)).toContain('worlds.entries.heading');
    expect(found.map(([path]) => path)).toContain('goals.chart.heading');
    expect(found.map(([path]) => path)).toContain('notebook.jot.heading');
    expect(found.map(([path]) => path)).toContain('art.book.heading');
    expect(found.map(([path]) => path)).toContain('auth.family.waitingHeading');
  });

  it.each(found)('%s', (_path, text) => {
    expect(text).toBe(titleCase(text));
  });
});
