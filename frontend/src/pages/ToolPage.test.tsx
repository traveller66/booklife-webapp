import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { site, stageNames, tools } from '../content/site';
import { renderAt } from '../test/render';

describe('ToolPage', () => {
  // Live tools have pages of their own (StoriesPage, ...); the placeholder is for the rest.
  const placeholders = tools.filter((tool) => tool.status !== 'live');

  it('gives every unbuilt tool a page with its stage, name, tagline, summary and features', () => {
    expect(placeholders.length).toBeGreaterThan(0);
    for (const tool of placeholders) {
      const { unmount } = renderAt(`/${tool.slug}`);
      expect(screen.getByRole('heading', { level: 1, name: tool.name })).toBeInTheDocument();
      expect(screen.getByText(stageNames[tool.stage])).toBeInTheDocument();
      expect(screen.getByText(tool.tagline)).toBeInTheDocument();
      expect(screen.getByText(tool.summary)).toBeInTheDocument();
      for (const feature of tool.features) expect(screen.getByText(feature)).toBeInTheDocument();
      expect(screen.getAllByText(site.promise).length).toBeGreaterThanOrEqual(1);
      unmount();
    }
  });

  it('says plainly that a placeholder is coming in phase 2', () => {
    renderAt('/art');
    expect(screen.getByText(/coming in phase 2/i)).toBeInTheDocument();
  });

  it('links back to the workshop', () => {
    renderAt('/notebook');
    expect(screen.getByRole('link', { name: /the workshop/i })).toHaveAttribute('href', '/#tools');
  });

  it('shows Not Found for a slug that is not a tool, including lookalikes, path tricks and the removed Rhyme Helper', () => {
    for (const path of ['/no-such-tool', '/Art', '/art%2F..', '/rhymes', '/__proto__', '/constructor']) {
      const { unmount } = renderAt(path);
      expect(screen.getByRole('heading', { level: 1, name: /fluttered off/i }), path).toBeInTheDocument();
      unmount();
    }
  });
});
