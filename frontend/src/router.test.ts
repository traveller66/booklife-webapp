import { describe, expect, it } from 'vitest';
import { RequireSignIn } from './components/RequireSignIn';
import { findTool, tools } from './content/site';
import { routes } from './router';

describe('routes', () => {
  const root = routes[0];
  const top = root.children ?? [];
  const guard = top.find((route) => route.Component === RequireSignIn);
  const guarded = guard?.children ?? [];
  /** Every page's route, in order, the guarded ones where the guard stands. */
  const children = top.flatMap((route) => (route === guard ? guarded : [route]));
  const pathOf = (route: (typeof children)[number]) => (route.index ? '(index)' : route.path);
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
      'sign-in',
      'join',
      'reset',
      'stories',
      'stories/:id',
      'stories/:id/characters/:characterId',
      'characters',
      'characters/:characterId',
      'worlds',
      'worlds/:id',
      'worlds/:id/entries/:entryId',
      'goals',
      'notebook',
      'notebook/:id',
      'art',
      'art/:id',
      'family',
      'export',
      ':slug',
      '*',
    ]);
  });

  it('keeps every page that holds a person’s work behind sign-in, and only those', () => {
    expect(guard?.path).toBeUndefined();
    expect(guarded.map(pathOf)).toEqual([
      'stories',
      'stories/:id',
      'stories/:id/characters/:characterId',
      'characters',
      'characters/:characterId',
      'worlds',
      'worlds/:id',
      'worlds/:id/entries/:entryId',
      'goals',
      'notebook',
      'notebook/:id',
      'art',
      'art/:id',
      'family',
      'export',
    ]);
    expect(top.filter((route) => route !== guard).map(pathOf)).toEqual([
      '(index)',
      'about',
      'sign-in',
      'join',
      'reset',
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
      'chapters/:chapterId',
      'corkboard',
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
