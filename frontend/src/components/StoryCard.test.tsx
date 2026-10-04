import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Story } from '../lib/stories';
import { StoryCard } from './StoryCard';

const story: Story = {
  id: '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f',
  worldId: null,
  title: 'The Mossy Glade',
  kind: 'childrens_book',
  status: 'drafting',
  synopsis: '',
  archivedAt: null,
  createdAt: '2026-10-03T17:00:00.000Z',
  updatedAt: '2026-10-03T17:00:00.000Z',
};
const now = new Date('2026-10-03T20:00:00Z');

function renderCard(s: Story) {
  return render(
    <MemoryRouter>
      <ul>
        <StoryCard story={s} now={now} />
      </ul>
    </MemoryRouter>,
  );
}

describe('StoryCard', () => {
  it('links to the story and shows its title, kind, status and last edit', () => {
    renderCard(story);
    const link = screen.getByRole('link', { name: /the mossy glade/i });
    expect(link).toHaveAttribute('href', `/stories/${story.id}`);
    expect(screen.getByText('Children’s book')).toBeInTheDocument();
    expect(screen.getByText('Drafting')).toBeInTheDocument();
    expect(screen.getByText('Edited 3 hours ago')).toBeInTheDocument();
    expect(screen.queryByText('Put away')).not.toBeInTheDocument();
  });

  it('marks a story that is put away', () => {
    renderCard({ ...story, archivedAt: '2026-10-03T18:00:00.000Z' });
    expect(screen.getByText('Put away')).toBeInTheDocument();
  });

  it('shows a hostile title as text, never as markup', () => {
    renderCard({ ...story, title: '<img src=x onerror=alert(1)> & <b>bold</b>' });
    expect(screen.getByText('<img src=x onerror=alert(1)> & <b>bold</b>')).toBeInTheDocument();
    expect(document.querySelector('img, b')).toBeNull();
  });
});
