import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { home, site, tools } from '../content/site';
import { renderAt } from '../test/render';

describe('HomePage', () => {
  it('opens with the headline, the lede and two calls to action', () => {
    renderAt('/');
    expect(screen.getByRole('heading', { level: 1, name: home.headline })).toBeInTheDocument();
    expect(screen.getByText(home.lede)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: new RegExp(home.primaryCta.label) })).toHaveAttribute(
      'href',
      home.primaryCta.to,
    );
    expect(screen.getByRole('link', { name: home.secondaryCta.label })).toHaveAttribute(
      'href',
      home.secondaryCta.to,
    );
  });

  it('shows one card per tool in the workshop section', () => {
    renderAt('/');
    const workshop = within(screen.getByRole('region', { name: home.toolsHeading }));
    for (const tool of tools) {
      expect(workshop.getByRole('link', { name: new RegExp(tool.name) })).toHaveAttribute(
        'href',
        `/${tool.slug}`,
      );
    }
  });

  it('keeps Tesni’s layer on top of the Workshop cards, away until called', () => {
    renderAt('/');
    const workshop = screen.getByRole('region', { name: home.toolsHeading });
    const layer = workshop.querySelector('[data-cat]')!;
    expect(layer).toHaveAttribute('aria-hidden', 'true');
    expect(layer.nextElementSibling!.querySelectorAll('a')).toHaveLength(tools.length); // just above the cards
    expect(layer.querySelector(':scope > g')).toHaveAttribute('visibility', 'hidden');
  });

  it('walks through the journey in order', () => {
    renderAt('/');
    const journey = within(screen.getByRole('region', { name: home.journeyHeading }));
    const steps = journey.getAllByRole('listitem');
    expect(steps.map((li) => li.querySelector('h3')?.textContent)).toEqual(home.journey.map((s) => s.title));
    for (const step of home.journey) expect(journey.getByText(step.text)).toBeInTheDocument();
  });

  it('ends on the quote and the promise', () => {
    renderAt('/');
    expect(screen.getByText(home.quote.text)).toBeInTheDocument();
    expect(screen.getByText(home.quote.by)).toBeInTheDocument();
    expect(screen.getAllByText(site.promise).length).toBeGreaterThanOrEqual(1);
  });
});
