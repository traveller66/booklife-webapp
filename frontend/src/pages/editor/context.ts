import { useOutletContext } from 'react-router';
import type { ManuscriptChapter } from '../../lib/manuscript';
import type { Story } from '../../lib/stories';

/**
 * What the editor shell (pages/StoryPage.tsx) hands to the view inside it:
 * the story, the manuscript tree, and the ways to change both. The views
 * never fetch the story or the tree themselves, so switching between them
 * costs nothing and every count on the rail stays true.
 */

export type ManuscriptState =
  | { state: 'loading' }
  | { state: 'ready'; chapters: ManuscriptChapter[] }
  | { state: 'failed'; message: string; retry: boolean };

export interface EditorContext {
  story: Story;
  /** The story as just saved (the overview form), so the header and rail follow. */
  setStory(story: Story): void;
  /** The story is gone; the shell leaves for the shelf. */
  onDeleted(): void;
  manuscript: ManuscriptState;
  /** Fetch the tree again. A tree already on screen stays while the new one loads. */
  reload(): Promise<void>;
  /** Replace the tree outright, when a call answered with the new one. */
  setChapters(chapters: ManuscriptChapter[]): void;
}

export function useEditor(): EditorContext {
  return useOutletContext<EditorContext>();
}
