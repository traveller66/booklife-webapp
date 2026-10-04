import { fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { relationships as copy } from '../content/site';
import { fakeApi, makeCharacter, makeRelationship, makeStory, type FakeApi } from '../test/fake-api';
import { RelationshipMap } from './RelationshipMap';

function renderMap(storyId: string, characters: Array<{ id: string; name: string }>) {
  const router = createMemoryRouter([
    { path: '/', element: <RelationshipMap storyId={storyId} characters={characters} /> },
  ]);
  return render(<RouterProvider router={router} />);
}

describe('RelationshipMap', () => {
  let api: FakeApi;
  const story = makeStory({ title: 'Mist' });
  const wren = makeCharacter(story.id, { name: 'Wren' });
  const ash = makeCharacter(story.id, { name: 'Ash' });
  const moss = makeCharacter(story.id, { name: 'Moss' });

  afterEach(() => {
    api?.restore();
  });

  it('draws a node for every character and a line for every tie, and lists the ties in words', async () => {
    api = fakeApi(
      [story],
      [wren, ash, moss],
      [makeRelationship(wren, ash, { kind: 'rival', note: 'Orchard.' })],
    );
    const { container } = renderMap(story.id, [wren, ash, moss]);
    const list = await screen.findByRole('list', { name: copy.map.listLabel });
    const item = within(list).getByRole('listitem');
    expect(item).toHaveTextContent('Ash');
    expect(item).toHaveTextContent('Rival');
    expect(item).toHaveTextContent('Wren');
    expect(item).toHaveTextContent('Orchard.');
    const links = within(item).getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href')).sort()).toEqual(
      [`/stories/${story.id}/characters/${ash.id}`, `/stories/${story.id}/characters/${wren.id}`].sort(),
    );
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg.querySelectorAll('circle')).toHaveLength(3);
    expect(svg.querySelectorAll('line')).toHaveLength(1);
    expect(svg.textContent).toContain('Wren');
    expect(svg.textContent).toContain('Rival');
    expect(api.calls).toEqual([{ method: 'GET', url: `/api/stories/${story.id}/relationships` }]);
  });

  it('says a map needs two characters, and says when there are no ties yet', async () => {
    api = fakeApi([story], [wren]);
    const alone = renderMap(story.id, [wren]);
    expect(await screen.findByText(copy.map.needTwo)).toBeInTheDocument();
    alone.unmount();
    renderMap(story.id, [wren, ash]);
    expect(await screen.findByText(copy.map.empty)).toBeInTheDocument();
    expect(document.querySelector('svg')).toBeNull();
  });

  it('shows a failure in a sentence, with a retry only when the backend was out of reach', async () => {
    api = fakeApi([story], [wren, ash]);
    api.fail({ status: 500, body: { error: 'Could not read the relationships.' } });
    const { unmount } = renderMap(story.id, [wren, ash]);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the relationships.');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    unmount();
    api.fail('unreachable');
    renderMap(story.id, [wren, ash]);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    api.fail('ok');
    fireEvent.click(retry);
    expect(await screen.findByText(copy.map.empty)).toBeInTheDocument();
  });

  it('keeps a hostile name and note as text, in the drawing and the list', async () => {
    const evil = makeCharacter(story.id, { name: '<img src=x onerror=alert(1)>' });
    api = fakeApi([story], [wren, evil], [makeRelationship(wren, evil, { note: '<b>bold</b>' })]);
    const { container } = renderMap(story.id, [wren, evil]);
    await screen.findByRole('list', { name: copy.map.listLabel });
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(container.textContent).toContain('<b>bold</b>');
  });

  it('has no axe violations with a map drawn', async () => {
    api = fakeApi([story], [wren, ash], [makeRelationship(wren, ash)]);
    const { container } = renderMap(story.id, [wren, ash]);
    await screen.findByRole('list', { name: copy.map.listLabel });
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
