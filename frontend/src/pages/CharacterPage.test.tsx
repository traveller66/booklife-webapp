import { fireEvent, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { art, characters as copy, stories } from '../content/site';
import type { Character } from '../lib/characters';
import { fakeApi, makeCharacter, makeStory, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

describe('CharacterPage', () => {
  let api: FakeApi;
  const story = makeStory({ title: 'Mist' });

  afterEach(() => {
    api?.restore();
  });

  const open = async (overrides: Partial<Character> = {}) => {
    const character = makeCharacter(story.id, {
      name: 'Wren',
      role: 'protagonist',
      traits: 'Quick, kind.',
      ...overrides,
    });
    api = fakeApi([story], [character]);
    const rendered = renderAt(`/stories/${story.id}/characters/${character.id}`);
    await screen.findByRole('heading', { level: 1, name: character.name });
    // The ties section loads after the character; wait for it so later calls are predictable.
    await screen.findByText('Add another character to the cast first', { exact: false });
    await screen.findByText(art.characterPictures.empty);
    return { character, ...rendered };
  };

  it('opens the profile with its fields filled in, and a way back to the story', async () => {
    const { character } = await open({ backstory: 'Born in the mist.', arc: 'Up.', notes: 'Dry.' });
    expect(screen.getByLabelText(copy.profile.nameLabel)).toHaveValue('Wren');
    expect(screen.getByLabelText(copy.profile.roleLabel)).toHaveValue('protagonist');
    expect(screen.getByLabelText(copy.profile.traitsLabel)).toHaveValue('Quick, kind.');
    expect(screen.getByLabelText(copy.profile.backstoryLabel)).toHaveValue('Born in the mist.');
    expect(screen.getByLabelText(copy.profile.arcLabel)).toHaveValue('Up.');
    expect(screen.getByLabelText(copy.profile.notesLabel)).toHaveValue('Dry.');
    expect(screen.getByText('Protagonist', { selector: 'span.pill' })).toBeInTheDocument();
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
        `/api/stories/${story.id}/characters`,
        `/api/stories/${story.id}/relationships`,
        `/api/art?characterId=${character.id}`,
      ].sort(),
    );
  });

  it('saves only what changed, and says so', async () => {
    const { character } = await open();
    fireEvent.change(screen.getByLabelText(copy.profile.nameLabel), {
      target: { value: '  Wren of the Glade ' },
    });
    fireEvent.change(screen.getByLabelText(copy.profile.arcLabel), {
      target: { value: 'From fear to flight.' },
    });
    fireEvent.click(screen.getByRole('button', { name: copy.profile.save }));
    await screen.findByRole('heading', { level: 1, name: 'Wren of the Glade' });
    expect(screen.getByRole('status')).toHaveTextContent(copy.profile.saved);
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/characters/${character.id}`,
      body: { name: 'Wren of the Glade', arc: 'From fear to flight.' },
    });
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
  });

  it('treats a character reached under the wrong story as not there', async () => {
    const character = makeCharacter(story.id, { name: 'Wren' });
    api = fakeApi([story], [character]);
    renderAt(`/stories/00000000-0000-4000-8000-999999999999/characters/${character.id}`);
    expect(await screen.findByRole('heading', { level: 1, name: copy.profile.notFound })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Wren' })).not.toBeInTheDocument();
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

  it('has no axe violations with the profile loaded', async () => {
    const { container } = await open();
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
