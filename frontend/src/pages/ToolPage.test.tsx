import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Tool } from '../content/site';
import { site, stageNames, tools } from '../content/site';
import { renderAt } from '../test/render';

// Since step 18 every tool in the workshop is built, so the placeholder is
// tested with a tool made up here, added to the real list for this file only.
const { sketchbook } = vi.hoisted(() => ({
  sketchbook: {
    slug: 'sketchbook',
    name: 'Sketchbook',
    icon: 'pen',
    tagline: 'Rough ideas, drawn quickly',
    summary: 'A place for the rough sketches a story starts from.',
    features: ['Draw with a finger or a mouse', 'Keep each sketch with its story'],
    stage: 'ideation',
    status: 'coming-soon',
  } satisfies Tool,
}));
vi.mock('../content/site', async (importOriginal) => {
  const real = await importOriginal<typeof import('../content/site')>();
  const all: Tool[] = [...real.tools, sketchbook];
  return { ...real, tools: all, findTool: (slug: string) => all.find((tool) => tool.slug === slug) };
});

describe('ToolPage', () => {
  // Live tools have pages of their own (StoriesPage, ...); the placeholder is for the rest.
  const placeholders = tools.filter((tool) => tool.status !== 'live');

  it('gives every unbuilt tool a page with its stage, name, tagline, summary and features', () => {
    expect(placeholders.map((tool) => tool.slug)).toEqual(['sketchbook']);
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
    renderAt('/sketchbook');
    expect(screen.getByText(/coming in phase 2/i)).toBeInTheDocument();
  });

  it('links back to the workshop', () => {
    renderAt('/sketchbook');
    expect(screen.getByRole('link', { name: /the workshop/i })).toHaveAttribute('href', '/#tools');
  });

  it('shows Not Found for a slug that is not a tool, including lookalikes, path tricks and the removed Rhyme Helper', () => {
    for (const path of [
      '/no-such-tool',
      '/Sketchbook',
      '/sketchbook%2F..',
      '/rhymes',
      '/__proto__',
      '/constructor',
    ]) {
      const { unmount } = renderAt(path);
      expect(screen.getByRole('heading', { level: 1, name: /fluttered off/i }), path).toBeInTheDocument();
      unmount();
    }
  });
});
