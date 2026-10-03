import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { about, roadmap, stageNames, tools } from '../content/site';
import { renderAt } from '../test/render';

describe('AboutPage', () => {
  it('explains why, in the words from the content file', () => {
    renderAt('/about');
    expect(screen.getByRole('heading', { level: 1, name: about.headline })).toBeInTheDocument();
    for (const text of about.paragraphs) expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('lays the roadmap out stage by stage, numbered, in order', () => {
    renderAt('/about');
    const region = within(screen.getByRole('region', { name: about.roadmapHeading }));
    const stageHeadings = region.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(stageHeadings).toEqual(roadmap.map((group) => stageNames[group.stage]));
    for (const group of roadmap) expect(region.getByText(group.intro)).toBeInTheDocument();
  });

  it('links the tools that have a page and marks the rest as planned', () => {
    renderAt('/about');
    const region = within(screen.getByRole('region', { name: about.roadmapHeading }));
    const items = roadmap.flatMap((group) => group.items);
    const withPage = items.filter((item) => item.slug);
    const planned = items.filter((item) => !item.slug);

    expect(region.getAllByRole('link')).toHaveLength(withPage.length);
    for (const item of withPage) {
      expect(region.getByRole('link', { name: item.name })).toHaveAttribute('href', `/${item.slug}`);
    }
    expect(region.getAllByText('Planned')).toHaveLength(planned.length);
    for (const item of items) expect(region.getByText(item.blurb)).toBeInTheDocument();
    expect(withPage).toHaveLength(tools.length);
  });
});
