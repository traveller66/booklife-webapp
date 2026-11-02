import { describe, expect, it } from 'vitest';
import { about, findTool, home, roadmap, tools } from './site';

describe('site content', () => {
  it('gives every tool a unique, URL-safe slug', () => {
    const slugs = tools.map((tool) => tool.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z][a-z0-9-]*$/);
  });

  it('never lets a tool slug collide with a top-level page', () => {
    for (const tool of tools) expect(['about']).not.toContain(tool.slug);
  });

  it('links every roadmap item with a slug to a real tool', () => {
    for (const stage of roadmap) {
      for (const item of stage.items) {
        if (item.slug) expect(findTool(item.slug), `${item.name} → ${item.slug}`).toBeDefined();
      }
    }
  });

  it('lists every tool somewhere on the roadmap', () => {
    const onRoadmap = new Set(roadmap.flatMap((stage) => stage.items.map((item) => item.slug)));
    for (const tool of tools) expect(onRoadmap, tool.name).toContain(tool.slug);
  });

  it('describes twenty-two tools in all, as the About page says', () => {
    expect(roadmap.flatMap((stage) => stage.items)).toHaveLength(22);
    expect(about.roadmapIntro).toMatch(/^Twenty-two tools/);
  });

  it('has seven tools in the workshop, as the home page says', () => {
    expect(tools).toHaveLength(7);
    expect(home.toolsIntro).toMatch(/^Seven tools/);
  });

  it('no longer has a Rhyme Helper anywhere (Rick, 2026-10-05)', () => {
    expect(findTool('rhymes')).toBeUndefined();
    expect(JSON.stringify({ tools, roadmap, about, home })).not.toMatch(/rhyme/i);
  });
});
