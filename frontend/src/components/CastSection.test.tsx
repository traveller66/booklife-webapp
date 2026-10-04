import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { characters as copy } from '../content/site';
import { fakeApi, makeCharacter, makeStory, type FakeApi } from '../test/fake-api';
import { CastSection } from './CastSection';

/** The section alone, inside a router (its links need one). */
function renderCast(storyId: string) {
  const router = createMemoryRouter([{ path: '/', element: <CastSection storyId={storyId} /> }]);
  return render(<RouterProvider router={router} />);
}

describe('CastSection', () => {
  let api: FakeApi;
  const story = makeStory({ title: 'Mist' });

  afterEach(() => {
    api?.restore();
  });

  it('lists the cast by name, each a link to their profile, with the role shown', async () => {
    const wren = makeCharacter(story.id, { name: 'Wren', role: 'protagonist' });
    const ash = makeCharacter(story.id, { name: 'Ash', role: 'minor' });
    api = fakeApi([story], [wren, ash]);
    renderCast(story.id);
    const list = await screen.findByRole('list');
    const links = within(list).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['AshMinor', 'WrenProtagonist']);
    expect(links[0]).toHaveAttribute('href', `/stories/${story.id}/characters/${ash.id}`);
    expect(links[1]).toHaveAttribute('href', `/stories/${story.id}/characters/${wren.id}`);
    expect(api.calls[0]).toEqual({ method: 'GET', url: `/api/stories/${story.id}/characters` });
  });

  it('says when there is no one yet, and the form is ready', async () => {
    api = fakeApi([story]);
    renderCast(story.id);
    expect(await screen.findByText(copy.cast.empty)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.cast.add.submit })).toBeEnabled();
  });

  it('adds a character, trims the name, puts them in order and clears the form', async () => {
    api = fakeApi([story], [makeCharacter(story.id, { name: 'Wren' })]);
    renderCast(story.id);
    await screen.findByRole('list');
    fireEvent.change(screen.getByLabelText(copy.cast.add.nameLabel), { target: { value: '  Ash  ' } });
    fireEvent.change(screen.getByLabelText(copy.cast.add.roleLabel), { target: { value: 'antagonist' } });
    fireEvent.click(screen.getByRole('button', { name: copy.cast.add.submit }));
    await waitFor(() =>
      expect(
        within(screen.getByRole('list'))
          .getAllByRole('link')
          .map((l) => l.textContent),
      ).toEqual(['AshAntagonist', 'WrenSupporting']),
    );
    expect(screen.getByLabelText(copy.cast.add.nameLabel)).toHaveValue('');
    expect(screen.getByLabelText(copy.cast.add.roleLabel)).toHaveValue('supporting');
    expect(api.calls.at(-1)).toEqual({
      method: 'POST',
      url: `/api/stories/${story.id}/characters`,
      body: { name: 'Ash', role: 'antagonist' },
    });
    expect(api.characters).toHaveLength(2);
  });

  it('refuses an empty name locally, and shows the server’s issues otherwise', async () => {
    api = fakeApi([story]);
    renderCast(story.id);
    await screen.findByText(copy.cast.empty);
    fireEvent.click(screen.getByRole('button', { name: copy.cast.add.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A character needs a name.');
    expect(screen.getByLabelText(copy.cast.add.nameLabel)).toHaveAttribute('aria-invalid', 'true');
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0);

    api.fail({
      status: 400,
      body: { error: 'Refused.', issues: [{ path: 'name', message: 'Too long.' }] },
    });
    fireEvent.change(screen.getByLabelText(copy.cast.add.nameLabel), { target: { value: 'Fine' } });
    fireEvent.click(screen.getByRole('button', { name: copy.cast.add.submit }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Too long.'));
    expect(api.characters).toHaveLength(0);
  });

  it('shows a failure in a sentence, with a retry only when the backend was out of reach', async () => {
    api = fakeApi([story]);
    api.fail({ status: 500, body: { error: 'Could not read the cast.' } });
    const { unmount } = renderCast(story.id);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the cast.');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.cast.add.submit })).toBeDisabled();
    unmount();

    api.fail('unreachable');
    renderCast(story.id);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    api.fail('ok');
    fireEvent.click(retry);
    expect(await screen.findByText(copy.cast.empty)).toBeInTheDocument();
  });

  it('keeps a hostile name as text', async () => {
    api = fakeApi([story], [makeCharacter(story.id, { name: '<img src=x onerror=alert(1)>' })]);
    const { container } = renderCast(story.id);
    const list = await screen.findByRole('list');
    expect(list).toHaveTextContent('<img src=x onerror=alert(1)>');
    expect(container.querySelector('img')).toBeNull();
  });

  it('has no axe violations with a cast loaded', async () => {
    api = fakeApi([story], [makeCharacter(story.id, { name: 'Wren' })]);
    const { container } = renderCast(story.id);
    await screen.findByRole('list');
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
