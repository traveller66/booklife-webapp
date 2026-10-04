import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Tool } from '../content/site';
import { ToolCard } from './ToolCard';

const base: Tool = {
  slug: 'rhymes',
  name: 'Rhyme Helper',
  icon: 'music',
  tagline: 'The right word, in the right sound',
  summary: 'A summary.',
  features: ['One', 'Two'],
  stage: 'drafting',
  status: 'coming-soon',
};

function renderCard(tool: Tool) {
  return render(
    <MemoryRouter>
      <ToolCard tool={tool} />
    </MemoryRouter>,
  );
}

describe('ToolCard', () => {
  it('is one link to the tool, named by the tool', () => {
    renderCard(base);
    const link = screen.getByRole('link', { name: /rhyme helper/i });
    expect(link).toHaveAttribute('href', '/rhymes');
    expect(link).toHaveTextContent(base.tagline);
  });

  it('labels each status honestly', () => {
    const { rerender } = renderCard(base);
    expect(screen.getByText('Coming soon')).toBeInTheDocument();
    rerender(
      <MemoryRouter>
        <ToolCard tool={{ ...base, status: 'live' }} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Ready')).toBeInTheDocument();
    rerender(
      <MemoryRouter>
        <ToolCard tool={{ ...base, status: 'planned' }} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Planned')).toBeInTheDocument();
  });

  it('colours the pill solid blue unless the tool is live', () => {
    const { rerender } = renderCard(base);
    expect(screen.getByText('Coming soon')).toHaveClass('pill--blue');
    rerender(
      <MemoryRouter>
        <ToolCard tool={{ ...base, status: 'live' }} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Ready')).not.toHaveClass('pill--blue');
  });

  it('escapes whatever the content file says, so content can never inject markup', () => {
    renderCard({ ...base, name: '<img src=x onerror=alert(1)>', tagline: '<b>bold</b>' });
    expect(document.querySelector('img')).toBeNull();
    expect(document.querySelector('b')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
  });
});
