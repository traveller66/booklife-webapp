import { createBrowserRouter, type RouteObject } from 'react-router';
import { AppShell } from './components/AppShell';
import { AboutPage } from './pages/AboutPage';
import { CharacterPage } from './pages/CharacterPage';
import { CharactersPage } from './pages/CharactersPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { StoriesPage } from './pages/StoriesPage';
import { StoryPage } from './pages/StoryPage';
import { ToolPage } from './pages/ToolPage';

/**
 * Every page on the site. Tools that are not built yet (/art, /goals, ...)
 * share one placeholder component that looks its content up in
 * content/site.ts by the URL's slug. A tool that is live gets its own routes
 * ahead of that placeholder, at the same address, so links never change.
 * To add a page, add a route here; to add a tool, add an entry in site.ts.
 */
export const routes: RouteObject[] = [
  {
    path: '/',
    Component: AppShell,
    children: [
      { index: true, Component: HomePage },
      { path: 'about', Component: AboutPage },
      { path: 'stories', Component: StoriesPage },
      { path: 'stories/:id', Component: StoryPage },
      { path: 'stories/:id/characters/:characterId', Component: CharacterPage },
      { path: 'characters', Component: CharactersPage },
      { path: ':slug', Component: ToolPage },
      { path: '*', Component: NotFoundPage },
    ],
  },
];

export const router = createBrowserRouter(routes);
