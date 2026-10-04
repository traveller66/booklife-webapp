import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { relationships as copy } from '../content/site';
import { fakeApi, makeCharacter, makeRelationship, makeStory, type FakeApi } from '../test/fake-api';
import { RelationshipsSection } from './RelationshipsSection';

function renderTies(storyId: string, characterId: string) {
  const router = createMemoryRouter([
    { path: '/', element: <RelationshipsSection storyId={storyId} characterId={characterId} /> },
  ]);
  return render(<RouterProvider router={router} />);
}

describe('RelationshipsSection', () => {
  let api: FakeApi;
  const story = makeStory({ title: 'Mist' });
  const wren = makeCharacter(story.id, { name: 'Wren' });
  const ash = makeCharacter(story.id, { name: 'Ash' });
  const moss = makeCharacter(story.id, { name: 'Moss' });

  afterEach(() => {
    api?.restore();
  });

  it('lists this character’s ties, seen from their side, each a link to the other profile', async () => {
    api = fakeApi(
      [story],
      [wren, ash, moss],
      [makeRelationship(ash, wren, { kind: 'rival' }), makeRelationship(ash, moss, { kind: 'friend' })],
    );
    renderTies(story.id, wren.id);
    const list = await screen.findByRole('list');
    const forms = within(list).getAllByRole('form');
    expect(forms).toHaveLength(1);
    expect(forms[0]).toHaveAccessibleName(`${copy.profile.tieWith} Ash`);
    expect(within(forms[0]!).getByRole('link', { name: 'Ash' })).toHaveAttribute(
      'href',
      `/stories/${story.id}/characters/${ash.id}`,
    );
    expect(within(forms[0]!).getByLabelText(copy.profile.kindLabel)).toHaveValue('rival');
    expect(api.calls.map((c) => c.url).sort()).toEqual([
      `/api/stories/${story.id}/characters`,
      `/api/stories/${story.id}/relationships`,
    ]);
  });

  it('offers only the cast members not yet tied, and adds a tie', async () => {
    api = fakeApi([story], [wren, ash, moss], [makeRelationship(wren, ash)]);
    renderTies(story.id, wren.id);
    const withSelect = await screen.findByLabelText(copy.profile.add.withLabel);
    expect(
      within(withSelect)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Moss']);
    fireEvent.change(screen.getByLabelText('Kind', { selector: '#tie-kind' }), {
      target: { value: 'mentor' },
    });
    fireEvent.change(screen.getByLabelText('Note', { selector: '#tie-note' }), {
      target: { value: 'Moss taught Wren to fly.' },
    });
    fireEvent.click(screen.getByRole('button', { name: copy.profile.add.submit }));
    await waitFor(() => expect(within(screen.getByRole('list')).getAllByRole('form')).toHaveLength(2));
    expect(api.calls.at(-1)).toEqual({
      method: 'POST',
      url: `/api/stories/${story.id}/relationships`,
      body: { characterA: wren.id, characterB: moss.id, kind: 'mentor', note: 'Moss taught Wren to fly.' },
    });
    // Everyone is tied now: the form gives way to a sentence.
    expect(await screen.findByText(copy.profile.everyone)).toBeInTheDocument();
    expect(screen.queryByLabelText(copy.profile.add.withLabel)).not.toBeInTheDocument();
  });

  it('says when the cast is too small for a tie, and when there are none yet', async () => {
    api = fakeApi([story], [wren]);
    const alone = renderTies(story.id, wren.id);
    expect(await screen.findByText(copy.profile.alone)).toBeInTheDocument();
    expect(screen.getByText(copy.profile.empty)).toBeInTheDocument();
    alone.unmount();
    renderTies(story.id, wren.id);
    api.characters.push(ash);
    expect(await screen.findByText(copy.profile.empty)).toBeInTheDocument();
  });

  it('changes a tie’s kind and note in place, sending only what changed', async () => {
    const tie = makeRelationship(wren, ash, { kind: 'friend', note: '' });
    api = fakeApi([story], [wren, ash], [tie]);
    renderTies(story.id, wren.id);
    const form = await screen.findByRole('form', { name: `${copy.profile.tieWith} Ash` });
    const save = within(form).getByRole('button', { name: copy.profile.save });
    expect(save).toBeDisabled();
    fireEvent.change(within(form).getByLabelText(copy.profile.kindLabel), { target: { value: 'rival' } });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() => expect(save).toBeDisabled());
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/relationships/${tie.id}`,
      body: { kind: 'rival' },
    });
    fireEvent.change(within(form).getByLabelText(copy.profile.noteLabel), { target: { value: 'Orchard.' } });
    fireEvent.click(save);
    await waitFor(() => expect(save).toBeDisabled());
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: `/api/relationships/${tie.id}`,
      body: { note: 'Orchard.' },
    });
  });

  it('removes a tie, and the other character comes back as a choice', async () => {
    const tie = makeRelationship(wren, ash);
    api = fakeApi([story], [wren, ash], [tie]);
    renderTies(story.id, wren.id);
    const form = await screen.findByRole('form', { name: `${copy.profile.tieWith} Ash` });
    expect(screen.getByText(copy.profile.everyone)).toBeInTheDocument();
    fireEvent.click(within(form).getByRole('button', { name: copy.profile.remove }));
    expect(await screen.findByLabelText(copy.profile.add.withLabel)).toBeInTheDocument();
    expect(screen.getByText(copy.profile.empty)).toBeInTheDocument();
    expect(api.calls.at(-1)).toEqual({ method: 'DELETE', url: `/api/relationships/${tie.id}` });
    expect(api.relationships).toEqual([]);
  });

  it('shows the server’s refusal on a tie and on the add form', async () => {
    const tie = makeRelationship(wren, ash);
    api = fakeApi([story], [wren, ash, moss], [tie]);
    renderTies(story.id, wren.id);
    const form = await screen.findByRole('form', { name: `${copy.profile.tieWith} Ash` });
    api.fail({ status: 500, body: { error: 'Could not delete the relationship.' } });
    fireEvent.click(within(form).getByRole('button', { name: copy.profile.remove }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Could not delete the relationship.');
    api.fail({
      status: 400,
      body: { error: 'Refused.', issues: [{ path: 'characterB', message: 'Those two are already linked.' }] },
    });
    fireEvent.click(screen.getByRole('button', { name: copy.profile.add.submit }));
    await waitFor(() =>
      expect(screen.getAllByRole('alert').at(-1)).toHaveTextContent('Those two are already linked.'),
    );
  });

  it('shows a failure to load in a sentence, with a retry only when the backend was out of reach', async () => {
    api = fakeApi([story], [wren, ash]);
    api.fail('unreachable');
    renderTies(story.id, wren.id);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    api.fail('ok');
    fireEvent.click(retry);
    expect(await screen.findByText(copy.profile.empty)).toBeInTheDocument();
  });

  it('has no axe violations with ties and the form shown', async () => {
    api = fakeApi([story], [wren, ash, moss], [makeRelationship(wren, ash)]);
    const { container } = renderTies(story.id, wren.id);
    await screen.findByLabelText(copy.profile.add.withLabel);
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
