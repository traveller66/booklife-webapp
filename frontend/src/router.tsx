import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { AppShell } from './components/AppShell';
import { RequireSignIn } from './components/RequireSignIn';
import { AboutPage } from './pages/AboutPage';
import { ArtPage } from './pages/ArtPage';
import { CharacterPage } from './pages/CharacterPage';
import { CharactersPage } from './pages/CharactersPage';
import { EntryPage } from './pages/EntryPage';
import { ExportPage } from './pages/ExportPage';
import { FamilyPage } from './pages/FamilyPage';
import { GoalsPage } from './pages/GoalsPage';
import { BeatsView } from './pages/editor/BeatsView';
import { ChapterView } from './pages/editor/ChapterView';
import { ManuscriptView } from './pages/editor/ManuscriptView';
import { CorkboardView } from './pages/editor/CorkboardView';
import { OverviewView } from './pages/editor/OverviewView';
import { WriteView } from './pages/editor/WriteView';
import { HomePage } from './pages/HomePage';
import { JoinPage } from './pages/JoinPage';
import { NotebookPage } from './pages/NotebookPage';
import { NotePage } from './pages/NotePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PicturePage } from './pages/PicturePage';
import { ResetPage } from './pages/ResetPage';
import { SignInPage } from './pages/SignInPage';
import { StoriesPage } from './pages/StoriesPage';
import { StoryPage } from './pages/StoryPage';
import { ToolPage } from './pages/ToolPage';
import { WorldPage } from './pages/WorldPage';
import { WorldsPage } from './pages/WorldsPage';

/**
 * Every page on the site. A tool that is not built yet shares one
 * placeholder component that looks its content up in content/site.ts by
 * the URL's slug (since step 18 every tool in the workshop is built). A tool that is live gets its own routes
 * ahead of that placeholder, at the same address, so links never change.
 * To add a page, add a route here; to add a tool, add an entry in site.ts.
 *
 * /stories/:id is the book editor: one shell that loads the story and the
 * manuscript, with the views nested under it (step 14b). A character's
 * profile keeps its own page beside it, and since V12 an address of its
 * own too (/characters/:characterId), since a sketch has no story. Worlds (step 15) belong to the
 * writer rather than to a story, so they have addresses of their own, as
 * do the writer's goals (step 16), the notebook (step 17) and Art Grab
 * (step 18).
 *
 * Since step 23 every page that holds a person's work sits inside
 * RequireSignIn, which sends a signed-out visitor to /sign-in and back.
 * Home, About, Sign In, Join, Reset and the placeholder pages are open.
 */
export const routes: RouteObject[] = [
  {
    path: '/',
    Component: AppShell,
    children: [
      { index: true, Component: HomePage },
      { path: 'about', Component: AboutPage },
      { path: 'sign-in', Component: SignInPage },
      { path: 'join', Component: JoinPage },
      { path: 'reset', Component: ResetPage },
      {
        Component: RequireSignIn,
        children: [
          { path: 'stories', Component: StoriesPage },
          {
            path: 'stories/:id',
            Component: StoryPage,
            children: [
              { index: true, Component: OverviewView },
              { path: 'manuscript', Component: ManuscriptView },
              { path: 'write/:sceneId', Component: WriteView },
              // A chapter read as one, every scene on one page (step 29b).
              { path: 'chapters/:chapterId', Component: ChapterView },
              { path: 'corkboard', Component: CorkboardView },
              // The corkboard took the outline's place (step 28b); an old link still arrives.
              { path: 'outline', element: <Navigate to="../corkboard" replace /> },
              { path: 'beats', Component: BeatsView },
            ],
          },
          { path: 'stories/:id/characters/:characterId', Component: CharacterPage },
          { path: 'characters', Component: CharactersPage },
          // A character's own address (V12): a sketch has no story to live under; the story address above still works.
          { path: 'characters/:characterId', Component: CharacterPage },
          { path: 'worlds', Component: WorldsPage },
          { path: 'worlds/:id', Component: WorldPage },
          { path: 'worlds/:id/entries/:entryId', Component: EntryPage },
          { path: 'goals', Component: GoalsPage },
          { path: 'notebook', Component: NotebookPage },
          { path: 'notebook/:id', Component: NotePage },
          { path: 'art', Component: ArtPage },
          { path: 'art/:id', Component: PicturePage },
          { path: 'family', Component: FamilyPage },
          // The writer's work as files they keep (step 34).
          { path: 'export', Component: ExportPage },
        ],
      },
      { path: ':slug', Component: ToolPage },
      { path: '*', Component: NotFoundPage },
    ],
  },
];

export const router = createBrowserRouter(routes);
