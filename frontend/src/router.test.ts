import { describe, expect, it } from 'vitest';
import { tools } from './content/site';
import { routes } from './router';

describe('routes', () => {
  const root = routes[0];
  const children = root.children ?? [];
  const paths = children.map((route) => (route.index ? '(index)' : route.path));

  it('has one root layout with the pages as children', () => {
    expect(routes).toHaveLength(1);
    expect(root.path).toBe('/');
    expect(root.Component).toBeDefined();
  });

  it('serves home, about, the tool pages and a catch-all, in that order', () => {
    expect(paths).toEqual(['(index)', 'about', ':slug', '*']);
  });

  it('cannot let a tool shadow a named page', () => {
    const named = children.filter((route) => route.path && !route.path.includes(':') && route.path !== '*');
    for (const route of named) for (const tool of tools) expect(tool.slug).not.toBe(route.path);
  });
});
