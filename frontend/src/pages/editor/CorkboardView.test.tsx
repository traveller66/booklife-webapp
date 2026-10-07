import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { editor } from '../../content/site';
import { fakeApi, makeChapter, makeCharacter, makeScene, makeStory, type FakeApi } from '../../test/fake-api';
import { renderAt } from '../../test/render';

/**
 * The drag handlers are driven through the DndContext's own props: jsdom has
 * no layout, so a real pointer or keyboard drag cannot happen here. The
 * browser journeys drag for real.
 */
type Handlers = {
  onDragStart(event: unknown): void;
  onDragOver(event: unknown): void;
  onDragEnd(event: unknown): void;
  onDragCancel(): void;
  accessibility: {
    announcements: Record<string, (event: unknown) => string>;
    screenReaderInstructions: { draggable: string };
  };
};
const dnd = vi.hoisted(() => ({ props: null as unknown }));
vi.mock('@dnd-kit/core', async (importOriginal) => {
  const real = await importOriginal<typeof import('@dnd-kit/core')>();
  return {
    ...real,
    DndContext: (props: Parameters<typeof real.DndContext>[0]) => {
      dnd.props = props;
      return createElement(real.DndContext, props);
    },
  };
});
const board = () => dnd.props as Handlers;
const drag = async (card: string, over: string | null, via: string[] = []) => {
  act(() => board().onDragStart({ active: { id: card } }));
  for (const id of via) act(() => board().onDragOver({ active: { id: card }, over: { id } }));
  await act(async () => board().onDragEnd({ active: { id: card }, over: over ? { id: over } : null }));
};

const copy = editor.corkboard;

describe('CorkboardView', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  function book() {
    const story = makeStory({ title: 'Mist' });
    const wren = makeCharacter(story.id, { name: 'Wren' });
    const ash = makeCharacter(story.id, { name: 'Ash' });
    const one = makeChapter(story.id, { position: 1, title: 'One', summary: 'Wren waits.' });
    const two = makeChapter(story.id, { position: 2 });
    const three = makeChapter(story.id, { position: 3, title: 'Three' });
    const a = makeScene(one, {
      position: 1,
      title: 'The lane',
      summary: 'The mist comes up.',
      location: 'The lane end',
      povCharacterId: wren.id,
      tension: 4,
      status: 'first_draft',
      body: 'one two three',
    });
    const b = makeScene(one, { position: 2 });
    const c = makeScene(two, { position: 1, title: 'Dawn', povCharacterId: ash.id });
    api = fakeApi({
      stories: [story],
      characters: [wren, ash],
      chapters: [one, two, three],
      scenes: [a, b, c],
    });
    return { story, wren, ash, one, two, three, a, b, c };
  }

  const open = async (storyId: string, query = '') => {
    const rendered = renderAt(`/stories/${storyId}/corkboard${query}`);
    await screen.findByRole('heading', { level: 2, name: copy.heading });
    await screen.findAllByRole('heading', { level: 4 });
    return rendered;
  };
  const card = (name: string) => screen.getByRole('heading', { level: 4, name }).closest('li')!;
  const titles = (column: HTMLElement) =>
    within(column)
      .queryAllByRole('heading', { level: 4 })
      .map((h) => h.textContent);
  const column = (name: RegExp) => screen.getByRole('heading', { level: 3, name }).closest('section')!;

  it('pins every scene as a numbered card under its chapter, coloured by whose eyes', async () => {
    const { story, a } = book();
    await open(story.id);
    expect(screen.getByRole('heading', { level: 3, name: /One/ })).toBeInTheDocument();
    expect(screen.getByText('Wren waits.')).toBeInTheDocument();
    expect(titles(column(/One/))).toEqual(['The Lane', 'Scene 2']);
    expect(titles(column(/Chapter 2/))).toEqual(['Dawn']);
    expect(within(column(/Three/)).getByText(copy.noScenes)).toBeInTheDocument();

    const lane = card('The Lane');
    expect(within(lane).getByText('1')).toBeInTheDocument();
    expect(within(card('Dawn')).getByText('3')).toBeInTheDocument();
    expect(within(lane).getByText('The mist comes up.')).toBeInTheDocument();
    await within(lane).findByText('Wren');
    expect(within(lane).getByText('The lane end')).toBeInTheDocument();
    expect(within(lane).getByText('Tense')).toBeInTheDocument();
    expect(within(lane).getByText('3 words')).toBeInTheDocument();
    expect(within(lane).getByRole('link', { name: copy.write })).toHaveAttribute(
      'href',
      `/stories/${story.id}/write/${a.id}`,
    );
    expect(lane.className).toMatch(/pov0/);
    expect(card('Dawn').className).toMatch(/pov1/);
    const untold = card('Scene 2');
    expect(untold.className).toMatch(/povNone/);
    expect(within(untold).getByText(copy.unsaid)).toBeInTheDocument();
    expect(within(untold).getByText(copy.noPov)).toBeInTheDocument();

    // Where each scene has got to, stamped on its card; nothing for a scene without a status.
    const stamp = within(lane).getByText('First Draft');
    expect(stamp.className).toMatch(/stamp/);
    expect(stamp.className).toMatch(/firstDraft/);
    expect(stamp).toHaveTextContent(`${copy.status}: First Draft`);
    expect(untold.querySelector('[class*="stamp"]')).toBeNull();
    expect(card('Dawn').querySelector('[class*="stamp"]')).toBeNull();

    const legend = screen.getByRole('list', { name: copy.legend });
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Ash', 'Wren', copy.noPov]);
  });

  it('gives each card a handle to carry it by, named for the scene, with instructions for the keyboard', async () => {
    const { story } = book();
    await open(story.id);
    const handle = within(card('The Lane')).getByRole('button', { name: `${copy.move}: The Lane` });
    expect(handle).toHaveAttribute('aria-roledescription', 'sortable');
    // dnd-kit puts its instructions in the page a moment after the board.
    await waitFor(() =>
      expect(document.getElementById(handle.getAttribute('aria-describedby')!)).toHaveTextContent(
        copy.instructions,
      ),
    );
  });

  it('says when there is nothing to pin up yet, with a way to the manuscript', async () => {
    const story = makeStory();
    api = fakeApi([story]);
    renderAt(`/stories/${story.id}/corkboard`);
    const empty = await screen.findByText(copy.empty, { exact: false });
    expect(within(empty.closest('p')!).getByRole('link', { name: editor.nav.manuscript })).toHaveAttribute(
      'href',
      `/stories/${story.id}/manuscript`,
    );
  });

  it('opens one card for editing across the board, saves it, and shows the new facts', async () => {
    const { story, b } = book();
    await open(story.id);
    fireEvent.click(screen.getByRole('button', { name: `${copy.edit}: Scene 2` }));
    const editing = card('Scene 2');
    expect(editing.className).toMatch(/editing/);
    expect(within(editing).getByRole('button', { name: `${copy.move}: Scene 2` })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    fireEvent.change(within(editing).getByLabelText(editor.scene.summaryLabel), {
      target: { value: 'Ash arrives.' },
    });
    fireEvent.change(within(editing).getByLabelText(editor.scene.tensionLabel), { target: { value: '1' } });
    fireEvent.change(within(editing).getByLabelText(editor.scene.statusLabel), { target: { value: 'done' } });
    fireEvent.click(within(editing).getByRole('button', { name: editor.scene.save }));
    await waitFor(() => expect(within(card('Scene 2')).getByText('Ash arrives.')).toBeInTheDocument());
    expect(within(card('Scene 2')).getByText('Calm')).toBeInTheDocument();
    expect(within(card('Scene 2')).getByText('Done').className).toMatch(/done/);
    expect(within(card('Scene 2')).queryByLabelText(editor.scene.summaryLabel)).not.toBeInTheDocument();
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/scenes/${b.id}`,
      body: { summary: 'Ash arrives.', tension: 1, status: 'done' },
    });
  });

  it('closes a card again without saving', async () => {
    const { story } = book();
    await open(story.id);
    fireEvent.click(screen.getByRole('button', { name: `${copy.edit}: Scene 2` }));
    fireEvent.click(screen.getByRole('button', { name: `${copy.close}: Scene 2` }));
    expect(screen.queryByLabelText(editor.scene.summaryLabel)).not.toBeInTheDocument();
    expect(api.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
  });

  it('moves a card within its chapter: one new order, and the board follows', async () => {
    const { story, one, a, b } = book();
    await open(story.id);
    await drag(b.id, a.id);
    await waitFor(() => expect(titles(column(/One/))).toEqual(['Scene 1', 'The Lane']));
    expect(api.calls.filter((c) => c.method !== 'GET')).toEqual([
      { method: 'PUT', url: `/api/chapters/${one.id}/scenes/order`, body: { order: [b.id, a.id] } },
    ]);
  });

  it('moves a card to another chapter, showing it there while carried, then the scene and the order', async () => {
    const { story, two, a, c } = book();
    await open(story.id);
    act(() => board().onDragStart({ active: { id: a.id } }));
    act(() => board().onDragOver({ active: { id: a.id }, over: { id: c.id } }));
    expect(titles(column(/One/))).toEqual(['Scene 2']);
    expect(titles(column(/Chapter 2/))).toEqual(['The Lane', 'Dawn']);
    await act(async () => board().onDragEnd({ active: { id: a.id }, over: { id: a.id } }));
    await waitFor(() => expect(titles(column(/Chapter 2/))).toEqual(['The Lane', 'Dawn']));
    expect(api.calls.filter((call) => call.method !== 'GET')).toEqual([
      { method: 'PATCH', url: `/api/scenes/${a.id}`, body: { chapterId: two.id } },
      { method: 'PUT', url: `/api/chapters/${two.id}/scenes/order`, body: { order: [a.id, c.id] } },
    ]);
    expect(titles(column(/One/))).toEqual(['Scene 1']);
  });

  it('moves a card into an empty chapter by dropping it on the chapter', async () => {
    const { story, three, b } = book();
    await open(story.id);
    await drag(b.id, three.id, [three.id]);
    await waitFor(() => expect(titles(column(/Three/))).toEqual(['Scene 1']));
    expect(api.calls.filter((c) => c.method !== 'GET')).toEqual([
      { method: 'PATCH', url: `/api/scenes/${b.id}`, body: { chapterId: three.id } },
      { method: 'PUT', url: `/api/chapters/${three.id}/scenes/order`, body: { order: [b.id] } },
    ]);
  });

  it('asks nothing of the API for a card put down where it was, dropped off the board, or the drag cancelled', async () => {
    const { story, a, c } = book();
    await open(story.id);
    await drag(a.id, a.id);
    await drag(a.id, null, [c.id]);
    act(() => board().onDragStart({ active: { id: a.id } }));
    act(() => board().onDragOver({ active: { id: a.id }, over: { id: c.id } }));
    act(() => board().onDragCancel());
    expect(titles(column(/One/))).toEqual(['The Lane', 'Scene 2']);
    expect(titles(column(/Chapter 2/))).toEqual(['Dawn']);
    expect(api.calls.filter((call) => call.method !== 'GET')).toEqual([]);
  });

  it('marks the board only while a card is carried, so the page’s smooth scrolling rests for the drag', async () => {
    const { story, a } = book();
    await open(story.id);
    const carrying = () => document.querySelector('[data-carrying]');
    expect(carrying()).toBeNull();
    act(() => board().onDragStart({ active: { id: a.id } }));
    expect(carrying()).toContainElement(column(/One/));
    act(() => board().onDragCancel());
    expect(carrying()).toBeNull();
    act(() => board().onDragStart({ active: { id: a.id } }));
    await act(async () => board().onDragEnd({ active: { id: a.id }, over: { id: a.id } }));
    expect(carrying()).toBeNull();
  });

  it('says why a move was refused, and shows the book as it is', async () => {
    const { story, one, a, b } = book();
    await open(story.id);
    api.failAt(`/api/chapters/${one.id}/scenes/order`, { status: 400, body: { error: 'Not every scene.' } });
    await drag(b.id, a.id);
    expect(await screen.findByRole('alert')).toHaveTextContent('Not every scene.');
    expect(titles(column(/One/))).toEqual(['The Lane', 'Scene 2']);
    // The next carry clears the message.
    act(() => board().onDragStart({ active: { id: a.id } }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('tells a screen reader what is carried and where, by name, never by id', async () => {
    const { story, a, c, two } = book();
    await open(story.id);
    const say = board().accessibility.announcements;
    expect(board().accessibility.screenReaderInstructions.draggable).toBe(copy.instructions);
    expect(say.onDragStart!({ active: { id: a.id } })).toBe(`${copy.announce.picked} The Lane.`);
    expect(say.onDragOver!({ active: { id: a.id }, over: { id: c.id } })).toBe('The Lane: Dawn, Chapter 2.');
    expect(say.onDragOver!({ active: { id: a.id }, over: { id: two.id } })).toBe('The Lane: Chapter 2.');
    expect(say.onDragOver!({ active: { id: a.id }, over: null })).toBe('The Lane.');
    expect(say.onDragEnd!({ active: { id: a.id }, over: { id: c.id } })).toBe(
      `The Lane ${copy.announce.dropped} Dawn, Chapter 2.`,
    );
    expect(say.onDragEnd!({ active: { id: a.id }, over: null })).toBe(`The Lane ${copy.announce.returned}`);
    expect(say.onDragCancel!({ active: { id: a.id } })).toBe(`The Lane ${copy.announce.returned}`);
    expect(say.onDragOver!({ active: { id: a.id }, over: { id: 'nowhere' } })).toBe('The Lane: .');
  });

  describe('by point of view', () => {
    it('lays the cards out a row per member of the cast, in the book’s order, and back by chapter', async () => {
      const { story } = book();
      const { router } = await open(story.id);
      fireEvent.click(screen.getByRole('button', { name: copy.byPov }));
      expect(screen.getByRole('button', { name: copy.byPov })).toHaveAttribute('aria-pressed', 'true');
      expect(router.state.location.search).toBe('?by=pov');
      expect(await screen.findByText(copy.povIntro)).toBeInTheDocument();
      expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
        'Ash, 1 scene',
        'Wren, 1 scene',
        `${copy.noPov}, 1 scene`,
      ]);
      expect(titles(column(/^Wren/))).toEqual(['The Lane']);
      expect(titles(column(/^Ash/))).toEqual(['Dawn']);
      expect(titles(column(new RegExp(`^${copy.noPov}`)))).toEqual(['Scene 2']);
      expect(screen.queryByRole('list', { name: copy.legend })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: copy.byChapter }));
      expect(router.state.location.search).toBe('');
      expect(screen.getByRole('heading', { level: 3, name: /One/ })).toBeInTheDocument();
    });

    it('gives a scene the point of view of the row its card is dropped in, none included', async () => {
      const { story, ash, a, b } = book();
      await open(story.id, '?by=pov');
      await drag(a.id, `pov:${ash.id}`);
      await waitFor(() => expect(titles(column(/^Ash/))).toEqual(['The Lane', 'Dawn']));
      await drag(b.id, a.id); // over a card in Ash's row
      await waitFor(() => expect(titles(column(/^Ash/))).toEqual(['The Lane', 'Scene 2', 'Dawn']));
      await drag(a.id, 'pov:none');
      await waitFor(() => expect(titles(column(/^Ash/))).toEqual(['Scene 2', 'Dawn']));
      expect(api.calls.filter((c) => c.method !== 'GET')).toEqual([
        { method: 'PATCH', url: `/api/scenes/${a.id}`, body: { povCharacterId: ash.id } },
        { method: 'PATCH', url: `/api/scenes/${b.id}`, body: { povCharacterId: ash.id } },
        { method: 'PATCH', url: `/api/scenes/${a.id}`, body: { povCharacterId: null } },
      ]);
      expect(within(column(/^Wren/)).getByText(copy.noPovScenes)).toBeInTheDocument();
    });

    it('asks nothing for a card dropped in its own row, or nowhere', async () => {
      const { story, wren, a } = book();
      await open(story.id, '?by=pov');
      await drag(a.id, `pov:${wren.id}`);
      await drag(a.id, null);
      expect(api.calls.filter((c) => c.method !== 'GET')).toEqual([]);
    });
  });

  it('keeps hostile text as text', async () => {
    const story = makeStory();
    const chapter = makeChapter(story.id);
    api = fakeApi({
      stories: [story],
      chapters: [chapter],
      scenes: [makeScene(chapter, { summary: '<img src=x onerror=alert(1)>', location: '<b>b</b>' })],
    });
    await open(story.id);
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(screen.getByText('<b>b</b>')).toBeInTheDocument();
    expect(document.querySelector('main img, main b')).toBeNull();
  });

  it('has no axe violations, by chapter with a card open and by point of view', async () => {
    const { story } = book();
    const { container } = await open(story.id);
    fireEvent.click(screen.getByRole('button', { name: `${copy.edit}: Scene 2` }));
    const check = async () =>
      (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations.map(
        (v) => `${v.id}: ${v.help}`,
      );
    expect(await check()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: copy.byPov }));
    await screen.findByText(copy.povIntro);
    expect(await check()).toEqual([]);
  });
});
