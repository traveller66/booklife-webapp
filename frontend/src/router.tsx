import { createBrowserRouter, type RouteObject } from 'react-router';
import { AppShell } from './components/AppShell';
import { AboutPage } from './pages/AboutPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ToolPage } from './pages/ToolPage';

/**
 * Every page on the site. Tool pages (/stories, /characters, ...) share one
 * component that looks its content up in content/site.ts by the URL's slug.
 * To add a page, add a route here; to add a tool, add an entry in site.ts.
 */
export const routes: RouteObject[] = [
  {
    path: '/',
    Component: AppShell,
    children: [
      { index: true, Component: HomePage },
      { path: 'about', Component: AboutPage },
      { path: ':slug', Component: ToolPage },
      { path: '*', Component: NotFoundPage },
    ],
  },
];

export const router = createBrowserRouter(routes);
