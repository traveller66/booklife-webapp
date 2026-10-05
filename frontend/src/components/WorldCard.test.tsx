import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { worlds as copy } from '../content/site';
import type { World } from '../lib/worlds';
import { WorldCard } from './WorldCard';

const world: World = {
  id: '3c9e1f2a-4b5d-4e6f-8a7b-9c0d1e2f3a4b',
  name: 'the archipelago of earthsea',
  description: 'Islands without number, and the sea between.',
  rules: '',
  entryCount: 12,
  storyCount: 1,
  createdAt: '2026-10-04T17:00:00.000Z',
  updatedAt: '2026-10-04T17:00:00.000Z',
};
const now = new Date('2026-10-04T20:00:00Z');

function renderCard(w: World) {
  return render(
    <MemoryRouter>
      <ul>
        <WorldCard world={w} now={now} />
      </ul>
    </MemoryRouter>,
  );
}

describe('WorldCard', () => {
  it('is one link into the world: name in title case, description, counts, last edit', () => {
    renderCard(world);
    const link = screen.getByRole('link', { name: /The Archipelago of Earthsea/ });
    expect(link).toHaveAttribute('href', `/worlds/${world.id}`);
    expect(link).toHaveTextContent('Islands without number, and the sea between.');
    expect(link).toHaveTextContent('12 entries · 1 story');
    expect(link).toHaveTextContent(`${copy.list.edited} 3 hours ago`);
    expect(link).toHaveTextContent(copy.list.open);
    expect(screen.getByRole('time')).toHaveAttribute('dateTime', world.updatedAt);
  });

  it('leaves the description out when there is none', () => {
    const { container } = renderCard({ ...world, description: '', entryCount: 0, storyCount: 0 });
    expect(container.querySelectorAll('a > span')).toHaveLength(4);
    expect(screen.getByRole('link')).toHaveTextContent('no entries yet · no stories yet');
  });
});
