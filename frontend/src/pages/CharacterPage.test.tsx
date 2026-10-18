import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { art, characters as copy, relationships, stories } from '../content/site';
import type { Character } from '../lib/characters';
import { fakeApi, makeCharacter, makeChapter, makeScene, makeStory, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

describe('CharacterPage', () => {
  let api: FakeApi;
  const story = makeStory({ title: 'Mist' });

  afterEach(() => {
    api?.restore();
  });

  /** A character in the story, opened under the story's address, every section loaded. */
  const open = async (overrides: Partial<Character> = {}, at?: string) => {
    const character = makeCharacter(story.id, {
      name: 'Wren',
      role: 'protagonist',
      traits: 'Quick, kind.',
      ...overrides,
    });
    api = fakeApi([story], [character]);
    const rendered = renderAt(at ?? `/stories/${story.id}/characters/${character.id}`);
    await screen.findByRole('heading', { level: 1, name: character.name });
    // The ties, the pictures and the shelf load after the character; wait for them so later calls are predictable.
    await screen.findByText(relationships.profile.alone);
    await screen.findByText(art.characterPictures.empty);
    await screen.findByRole('option', { name: 'Mist' });
    return { character, ...rendered };
  };

  /** A sketch, opened at its own address. */
  const openSketch = async (overrides: Partial<Character> = {}) => {
    const sketch = makeCharacter(null, { name: 'Someone', tagline: 'A keeper of gulls.', ...overrides });
    api = fakeApi([story], [sketch]);
    const rendered = renderAt(`/characters/${sketch.id}`);
    await screen.findByRole('heading', { level: 1, name: sketch.name });
    await screen.findByRole('option', { name: 'Mist' });
    return { sketch, ...rendered };
  };

  it('opens the profile with its fields filled in, the story named, and a way back to it', async () => {
    const { character } = await open({
      backstory: 'Born in the mist.',
      arc: 'Up.',
      notes: 'Dry.',
      tagline: 'A pixie who clears the mist.',
      voice: 'Clipped.',
      secret: 'Afraid of the dark.',
    });
    expect(screen.getByLabelText(copy.profile.nameLabel)).toHaveValue('Wren');
    expect(screen.getByLabelText(copy.profile.roleLabel)).toHaveValue('protagonist');
    expect(screen.getByLabelText(copy.profile.storyLabel)).toHaveValue(story.id);
    expect(screen.getByLabelText(copy.profile.traitsLabel)).toHaveValue('Quick, kind.');
    expect(screen.getByLabelText(copy.profile.backstoryLabel)).toHaveValue('Born in the mist.');
    expect(screen.getByLabelText(copy.profile.arcLabel)).toHaveValue('Up.');
    expect(screen.getByLabelText(copy.profile.notesLabel)).toHaveValue('Dry.');
    const sketch = screen.getByRole('group', { name: copy.profile.sketch.heading });
    expect(within(sketch).getByLabelText(copy.profile.sketch.taglineLabel)).toHaveValue(
      'A pixie who clears the mist.',
    );
    expect(within(sketch).getByLabelText(copy.profile.sketch.voiceLabel)).toHaveValue('Clipped.');
    expect(within(sketch).getByLabelText(copy.profile.sketch.secretLabel)).toHaveValue('Afraid of the dark.');
    expect(within(sketch).getByLabelText(copy.profile.sketch.appearanceLabel)).toHaveValue('');
    expect(screen.getByText('A pixie who clears the mist.', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('Protagonist', { selector: 'span.pill' })).toBeInTheDocument();
    const where = screen.getByRole('link', { name: 'Mist' });
    expect(where.parentElement).toHaveTextContent(new RegExp(`^${copy.profile.inStory} Mist$`));
    expect(where).toHaveAttribute('href', `/stories/${story.id}`);
    expect(screen.getByRole('link', { name: copy.profile.back })).toHaveAttribute(
      'href',
      `/stories/${story.id}`,
    );
    expect(
      api.calls
        .map((c) => c.url)
        .filter((u) => u !== '/api/auth/session')
        .sort(),
    ).toEqual(
      [
        `/api/characters/${character.id}`,
        '/api/stories',
        `/api/stories/${story.id}/characters`,
        `/api/stories/${story.id}/relationships`,
        `/api/art?characterId=${character.id}`,
      ].sort(),
    );
  });

  it('opens at the character’s own address too, with the way back to all characters', async () => {
    const wren = makeCharacter(story.id, { name: 'Wren' });
    api = fakeApi([story], [wren]);
    renderAt(`/characters/${wren.id}`);
    await screen.findByRole('heading', { level: 1, name: 'Wren' });
    await screen.findByText(relationships.profile.alone);
    expect(screen.getByRole('link', { name: copy.profile.backToAll })).toHaveAttribute('href', '/characters');
    expect(screen.getByRole('link', { name: 'Mist' })).toHaveAttribute('href', `/stories/${story.id}`);
  });

  it('shows a sketch as one: no story, no ties, no pictures', async () => {
    const { sketch } = await openSketch();
    expect(screen.getByText(copy.profile.isSketch)).toBeInTheDocument();
    expect(screen.getByLabelText(copy.profile.storyLabel)).toHaveValue('');
    expect(screen.getByRole('option', { name: copy.profile.noStory })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: relationships.profile.heading })).not.toBeInTheDocument();
    expect(screen.queryByText(art.characterPictures.empty)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: copy.profile.backToAll })).toHaveAttribute('href', '/characters');
    expect(
      api.calls
        .map((c) => c.url)
        .filter((u) => u !== '/api/auth/session')
        .sort(),
    ).toEqual([`/api/characters/${sketch.id}`, '/api/stories'].sort());
  });

  it('places a sketch in a story, and the story’s sections appear', async () => {
    const { sketch } = await openSketch();
    fireEvent.change(screen.getByLabelText(copy.profile.storyLabel), { target: { value: story.id } });
    fireEvent.click(screen.getByRole('button', { name: copy.profile.save }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(copy.profile.saved));
    expect(api.calls.find((c) => c.method === 'PATCH')).toEqual({
      method: 'PATCH',
      url: `/api/characters/${sketch.id}`,
      body: { storyId: story.id },
    });
    expect(screen.getByRole('link', { name: 'Mist' })).toHaveAttribute('href', `/stories/${story.id}`);
    expect(screen.queryByText(copy.profile.isSketch)).not.toBeInTheDocument();
    expect(await screen.findByText(relationships.profile.alone)).toBeInTheDocument();
    expect(await screen.findByText(art.characterPictures.empty)).toBeInTheDocument();
  });

  it('takes a character out of the story in the address, then carries on at their own address', async () => {
    const { character, router } = await open();
    fireEvent.change(screen.getByLabelText(copy.profile.storyLabel), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: copy.profile.save }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/characters/${character.id}`));
    expect(api.calls.find((c) => c.method === 'PATCH')).toEqual({
      method: 'PATCH',
      url: `/api/characters/${character.id}`,
      body: { storyId: null },
    });
    expect(await screen.findByText(copy.profile.isSketch)).toBeInTheDocument();
    expect(screen.getByLabelText(copy.profile.storyLabel)).toHaveValue('');
  });

  it('shows why a move was refused, and keeps the character where they were', async () => {
    const character = makeCharacter(story.id, { name: 'Wren' });
    const chapter = makeChapter(story.id);
    api = fakeApi({
      stories: [story],
      characters: [character],
      chapters: [chapter],
      scenes: [makeScene(chapter, { povCharacterId: character.id })],
    });
    renderAt(`/characters/${character.id}`);
    await screen.findByRole('heading', { level: 1, name: 'Wren' });
    await screen.findByRole('option', { name: 'Mist' });
    fireEvent.change(screen.getByLabelText(copy.profile.storyLabel), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: copy.profile.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A scene is told from their point of view. Change that scene first.',
    );
    expect(api.characters[0]?.storyId).toBe(story.id);
    expect(screen.getByRole('link', { name: 'Mist' })).toBeInTheDocument();
  });

  it('keeps a put-away story as a choice, so the picker never shows the wrong story', async () => {
    const away = makeStory({ title: 'Put away', archivedAt: '2026-10-02T10:00:00.000Z' });
    const character = makeCharacter(away.id, { name: 'Old Thorn' });
    api = fakeApi([story, away], [character]);
    renderAt(`/characters/${character.id}`);
    await screen.findByRole('heading', { level: 1, name: 'Old Thorn' });
    await screen.findByRole('option', { name: 'Mist' });
    expect(screen.getByLabelText(copy.profile.storyLabel)).toHaveValue(away.id);
    expect(screen.getByRole('option', { name: 'Put Away' })).toBeInTheDocument();
  });

  it('saves only what changed, the sketch included, and says so', async () => {
    const { character } = await open();
    fireEvent.change(screen.getByLabelText(copy.profile.nameLabel), {
      target: { value: '  Wren of the Glade ' },
    });
    fireEvent.change(screen.getByLabelText(copy.profile.arcLabel), {
      target: { value: 'From fear to flight.' },
    });
    fireEvent.change(screen.getByLabelText(copy.profile.sketch.taglineLabel), {
      target: { value: ' A pixie. ' },
    });
    fireEvent.change(screen.getByLabelText(copy.profile.sketch.wantsLabel), {
      target: { value: 'The mist gone.' },
    });
    fireEvent.click(screen.getByRole('button', { name: copy.profile.save }));
    await screen.findByRole('heading', { level: 1, name: 'Wren of the Glade' });
    expect(screen.getByRole('status')).toHaveTextContent(copy.profile.saved);
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/characters/${character.id}`,
      body: {
        name: 'Wren of the Glade',
        arc: 'From fear to flight.',
        tagline: 'A pixie.',
        wants: 'The mist gone.',
      },
    });
    expect(screen.getByText('A pixie.', { selector: 'p' })).toBeInTheDocument();
  });

  it('changes the role, and the pill follows', async () => {
    await open();
    fireEvent.change(screen.getByLabelText(copy.profile.roleLabel), { target: { value: 'antagonist' } });
    fireEvent.click(screen.getByRole('button', { name: copy.profile.save }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(copy.profile.saved));
    expect(screen.getByText('Antagonist', { selector: 'span.pill' })).toHaveClass('pill--blue');
    expect(api.calls.at(-1)).toMatchObject({ method: 'PATCH', body: { role: 'antagonist' } });
  });

  it('says when nothing changed, without calling the server', async () => {
    await open();
    const before = api.calls.length;
    fireEvent.click(screen.getByRole('button', { name: copy.profile.save }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(copy.profile.nothingToSave));
    expect(api.calls).toHaveLength(before);
  });

  it('refuses an emptied name locally, and shows the server’s issues otherwise', async () => {
    await open();
    fireEvent.change(screen.getByLabelText(copy.profile.nameLabel), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: copy.profile.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A character needs a name.');
    expect(api.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);

    api.fail({
      status: 400,
      body: { error: 'Refused.', issues: [{ path: 'notes', message: 'Too long.' }] },
    });
    fireEvent.change(screen.getByLabelText(copy.profile.nameLabel), { target: { value: 'Fine' } });
    fireEvent.click(screen.getByRole('button', { name: copy.profile.save }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Too long.'));
  });

  it('asks before deleting, can be talked out of it, and goes back to the story after', async () => {
    const { character, router } = await open();
    fireEvent.click(screen.getByRole('button', { name: copy.profile.delete }));
    const dialog = screen.getByRole('dialog', { name: copy.profile.confirm.heading });
    expect(dialog).toHaveAttribute('open');
    fireEvent.click(screen.getByRole('button', { name: copy.profile.confirm.cancel }));
    expect(dialog).not.toHaveAttribute('open');
    expect(api.calls.filter((c) => c.method === 'DELETE')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: copy.profile.delete }));
    fireEvent.click(screen.getByRole('button', { name: copy.profile.confirm.confirm }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/stories/${story.id}`));
    expect(api.calls.filter((c) => c.method === 'DELETE')).toEqual([
      { method: 'DELETE', url: `/api/characters/${character.id}` },
    ]);
    expect(api.characters).toEqual([]);
  });

  it('goes back to all characters after deleting a sketch', async () => {
    const { router } = await openSketch();
    fireEvent.click(screen.getByRole('button', { name: copy.profile.delete }));
    fireEvent.click(screen.getByRole('button', { name: copy.profile.confirm.confirm }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/characters'));
    expect(api.characters).toEqual([]);
  });

  it('shows the problem when a delete fails, and stays on the page', async () => {
    const { router } = await open();
    api.fail({ status: 500, body: { error: 'Could not delete the character.' } });
    fireEvent.click(screen.getByRole('button', { name: copy.profile.delete }));
    fireEvent.click(screen.getByRole('button', { name: copy.profile.confirm.confirm }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete the character.');
    expect(router.state.location.pathname).toMatch(/\/characters\//);
  });

  it('says plainly when there is no character at the address', async () => {
    api = fakeApi([story]);
    renderAt(`/stories/${story.id}/characters/00000000-0000-4000-8000-999999999999`);
    expect(await screen.findByRole('heading', { level: 1, name: copy.profile.notFound })).toBeInTheDocument();
    for (const link of screen.getAllByRole('link', { name: copy.profile.back }))
      expect(link).toHaveAttribute('href', `/stories/${story.id}`);
    api.restore();
    api = fakeApi([story]);
    renderAt('/characters/00000000-0000-4000-8000-999999999999');
    const backs = await screen.findAllByRole('link', { name: copy.profile.backToAll });
    for (const link of backs) expect(link).toHaveAttribute('href', '/characters');
  });

  it('treats a character reached under the wrong story, or a sketch under any story, as not there', async () => {
    const character = makeCharacter(story.id, { name: 'Wren' });
    const sketch = makeCharacter(null, { name: 'Idea' });
    api = fakeApi([story], [character, sketch]);
    renderAt(`/stories/00000000-0000-4000-8000-999999999999/characters/${character.id}`);
    expect(await screen.findByRole('heading', { level: 1, name: copy.profile.notFound })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Wren' })).not.toBeInTheDocument();
    api.restore();
    api = fakeApi([story], [character, sketch]);
    renderAt(`/stories/${story.id}/characters/${sketch.id}`);
    expect(
      (await screen.findAllByRole('heading', { level: 1, name: copy.profile.notFound })).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole('heading', { level: 1, name: 'Idea' })).not.toBeInTheDocument();
  });

  it('shows the out-of-reach notice when no backend answers, and the server’s message on other failures', async () => {
    api = fakeApi([story]);
    api.fail('unreachable');
    renderAt(`/stories/${story.id}/characters/00000000-0000-4000-8000-000000000001`);
    expect(
      await screen.findByRole('heading', { level: 2, name: stories.unreachable.heading }),
    ).toBeInTheDocument();
    api.fail({ status: 500, body: { error: 'Could not read the character.' } });
    fireEvent.click(screen.getByRole('button', { name: stories.unreachable.retry }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the character.');
  });

  it('still opens when the shelf cannot be read: the picker offers none and the current story', async () => {
    const character = makeCharacter(story.id, { name: 'Wren' });
    api = fakeApi([story], [character]);
    api.failAt('/api/stories', { status: 500, body: { error: 'Could not read the shelf.' } });
    renderAt(`/characters/${character.id}`);
    await screen.findByRole('heading', { level: 1, name: 'Wren' });
    await waitFor(() => expect(api.calls.some((c) => c.url === '/api/stories')).toBe(true));
    expect(
      within(screen.getByLabelText(copy.profile.storyLabel))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([copy.profile.noStory, 'Mist']);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('has no axe violations with the profile loaded', async () => {
    const { container } = await open();
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  it('has no axe violations with a sketch loaded', async () => {
    const { container } = await openSketch();
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
