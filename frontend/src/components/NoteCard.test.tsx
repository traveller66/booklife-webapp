import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { notebook as copy } from '../content/site';
import type { NoteSummary } from '../lib/notes';
import { NoteCard } from './NoteCard';

const STORY = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const base: NoteSummary = {
  id: '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f',
  storyId: null,
  storyTitle: null,
  title: '',
  excerpt: 'A dragon sleeps under the harbour.\nThe fishermen leave it bread.',
  source: '',
  tags: [],
  createdAt: '2026-10-05T09:00:00.000Z',
  updatedAt: '2026-10-05T09:00:00.000Z',
};

function card(note: Partial<NoteSummary>) {
  return render(
    <MemoryRouter>
      <ul>
        <NoteCard note={{ ...base, ...note }} />
      </ul>
    </MemoryRouter>,
  );
}

describe('NoteCard', () => {
  it('is named by its first line when it has no title, and shows the rest beneath', () => {
    card({});
    const link = screen.getByRole('link', { name: 'A dragon sleeps under the harbour.' });
    expect(link).toHaveAttribute('href', `/notebook/${base.id}`);
    expect(screen.getByText('The fishermen leave it bread.')).toBeInTheDocument();
  });

  it('is named by its title, in title case, with the whole excerpt beneath', () => {
    card({ title: 'the harbour dragon' });
    expect(screen.getByRole('heading', { level: 3, name: 'The Harbour Dragon' })).toBeInTheDocument();
    expect(screen.getByText(/A dragon sleeps under the harbour\./)).toBeInTheDocument();
  });

  it('shows its tags, and links its story to every note on that story', () => {
    card({ tags: ['dragons', 'old map'], storyId: STORY, storyTitle: 'a wizard of earthsea' });
    expect(
      within(screen.getByRole('list', { name: 'Tags' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['dragons', 'old map']);
    expect(screen.getByRole('link', { name: 'A Wizard of Earthsea' })).toHaveAttribute(
      'href',
      `/notebook?story=${STORY}`,
    );
    expect(screen.getByText(new RegExp(copy.list.edited))).toBeInTheDocument();
  });

  it('leaves out what it does not have, and names an empty note plainly', () => {
    card({ excerpt: '' });
    expect(screen.getByRole('link', { name: copy.list.untitled })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Tags' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('shows whatever the writer typed as text, never as markup', () => {
    card({ title: '<img src=x onerror=alert(1)>', excerpt: '<b>bold</b>', tags: ['<i>'] });
    expect(document.querySelector('img')).toBeNull();
    expect(document.querySelector('b')).toBeNull();
    expect(document.querySelector('i')).toBeNull();
    expect(screen.getByText('<b>bold</b>')).toBeInTheDocument();
  });
});
