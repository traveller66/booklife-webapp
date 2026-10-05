import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { notebook } from '../content/site';
import { StoryNotesSection } from './StoryNotesSection';

describe('StoryNotesSection', () => {
  it('leads into the Notebook, filtered to the story, with the id kept inside the query string', () => {
    render(
      <MemoryRouter>
        <StoryNotesSection storyId="7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 2, name: notebook.storyNotes.heading })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: notebook.storyNotes.open })).toHaveAttribute(
      'href',
      '/notebook?story=7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f',
    );
  });

  it('escapes an id that is not one', () => {
    render(
      <MemoryRouter>
        <StoryNotesSection storyId="a&b/../c" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: notebook.storyNotes.open })).toHaveAttribute(
      'href',
      '/notebook?story=a%26b%2F..%2Fc',
    );
  });
});
