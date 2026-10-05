import { describe, expect, it } from 'vitest';
import { findTool, tools } from './content/site';
import { routes } from './router';

describe('routes', () => {
  const root = routes[0];
  const children = root.children ?? [];
  const paths = children.map((route) => (route.index ? '(index)' : route.path));
  const editor = children.find((route) => route.path === 'stories/:id');

  it('has one root layout with the pages as children', () => {
    expect(routes).toHaveLength(1);
    expect(root.path).toBe('/');
    expect(root.Component).toBeDefined();
  });

  it('serves home, about, the live tools, the placeholder tool pages and a catch-all, in that order', () => {
    expect(paths).toEqual([
      '(index)',
      'about',
      'stories',
      'stories/:id',
      'stories/:id/characters/:characterId',
      'characters',
      'worlds',
      'worlds/:id',
      'worlds/:id/entries/:entryId',
      'goals',
      'notebook',
      'notebook/:id',
      'art',
      'art/:id',
      ':slug',
      '*',
    ]);
  });

  it('nests the editor’s views under the story, with the overview first', () => {
    expect(editor?.Component).toBeDefined();
    expect((editor?.children ?? []).map((route) => (route.index ? '(index)' : route.path))).toEqual([
      '(index)',
      'manuscript',
      'write/:sceneId',
      'outline',
      'beats',
    ]);
  });

  it('gives a tool its own route exactly when it is live, and never shadows another page', () => {
    const named = children
      .map((route) => route.path?.split('/')[0])
      .filter((path): path is string => !!path && !path.includes(':') && path !== '*');
    for (const path of new Set(named)) {
      const tool = findTool(path);
      if (tool) expect(tool.status, `${path} has a route of its own`).toBe('live');
    }
    for (const tool of tools) {
      if (tool.status === 'live') expect(named, `${tool.name} is live`).toContain(tool.slug);
      else expect(named, `${tool.name} is not built yet`).not.toContain(tool.slug);
    }
  });
});
