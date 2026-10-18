import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { characters as copy, stories } from '../content/site';
import { fakeApi, makeCharacter, makeStory, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

describe('CharactersPage (everyone, sketches first)', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  // Both sections appear once everyone has loaded.
  const sketches = () => screen.findByRole('region', { name: copy.all.sketchesHeading });
  const inStories = () => screen.findByRole('region', { name: copy.all.storiesHeading });

  it('lists the sketches, then each story’s cast under its title, with one request', async () => {
    const mist = makeStory({ title: 'the mist' });
    const glade = makeStory({ title: 'The Glade' });
    const away = makeStory({ title: 'Put away', archivedAt: '2026-10-02T10:00:00.000Z' });
    const wren = makeCharacter(mist.id, { name: 'Wren', role: 'protagonist', tagline: 'A pixie.' });
    const ash = makeCharacter(mist.id, { name: 'Ash' });
    const moss = makeCharacter(glade.id, { name: 'Moss' });
    const old = makeCharacter(away.id, { name: 'Old Thorn' });
    const idea = makeCharacter(null, { name: 'An idea', tagline: 'A keeper of gulls.' });
    api = fakeApi([mist, glade, away], [wren, ash, moss, old, idea]);
    renderAt('/characters');
    expect(screen.getByRole('heading', { level: 1, name: copy.all.heading })).toBeInTheDocument();
    expect(screen.getByText(copy.all.intro)).toBeInTheDocument();

    const sketchList = within(await sketches()).getByRole('list', { name: copy.all.sketchesHeading });
    const sketchLinks = within(sketchList).getAllByRole('link');
    expect(sketchLinks).toHaveLength(1);
    expect(sketchLinks[0]).toHaveAttribute('href', `/characters/${idea.id}`);
    expect(sketchLinks[0]).toHaveTextContent('An idea');
    expect(sketchLinks[0]).toHaveTextContent('A keeper of gulls.');

    const casts = within(await inStories()).getAllByRole('list');
    expect(casts.map((list) => list.getAttribute('aria-label'))).toEqual([
      `${copy.all.castLabel} The Glade`,
      `${copy.all.castLabel} The Mist`,
      `${copy.all.castLabel} Put Away`,
    ]);
    expect(
      within(casts[1]!)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual([`/characters/${ash.id}`, `/characters/${wren.id}`]);
    expect(within(casts[1]!).getByText('Protagonist', { selector: 'span.pill' })).toBeInTheDocument();
    const headings = within(await inStories()).getAllByRole('heading', { level: 3 });
    expect(headings.map((h) => h.textContent)).toEqual([
      'The Glade',
      'The Mist',
      `Put Away${copy.all.putAway}`,
    ]);
    expect(within(headings[0]!).getByRole('link')).toHaveAttribute('href', `/stories/${glade.id}`);
    expect(api.calls.filter((c) => c.url !== '/api/auth/session')).toEqual([
      { method: 'GET', url: '/api/characters' },
    ]);
  });

  it('says plainly when there are no sketches, and when no one is in a story yet', async () => {
    api = fakeApi([]);
    renderAt('/characters');
    expect(await screen.findByText(copy.all.sketchesEmpty)).toBeInTheDocument();
    expect(screen.getByText(copy.all.storiesEmpty)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /the shelf/i })).toHaveAttribute('href', '/stories');
  });

  it('starts a sketch from the form, shows it in the list, and clears the form', async () => {
    api = fakeApi([]);
    renderAt('/characters');
    await screen.findByText(copy.all.sketchesEmpty);
    const form = screen.getByRole('form', { name: copy.all.start.heading });
    fireEvent.change(within(form).getByLabelText(copy.all.start.nameLabel), {
      target: { value: '  Someone  ' },
    });
    fireEvent.change(within(form).getByLabelText(copy.all.start.taglineLabel), {
      target: { value: ' A keeper of gulls. ' },
    });
    fireEvent.click(within(form).getByRole('button', { name: copy.all.start.submit }));
    const list = await within(await sketches()).findByRole('list', { name: copy.all.sketchesHeading });
    expect(within(list).getByRole('link')).toHaveTextContent('Someone');
    expect(within(list).getByRole('link')).toHaveTextContent('A keeper of gulls.');
    expect(within(form).getByRole('status')).toHaveTextContent(copy.all.start.started);
    expect(within(form).getByLabelText(copy.all.start.nameLabel)).toHaveValue('');
    expect(within(form).getByLabelText(copy.all.start.taglineLabel)).toHaveValue('');
    expect(api.calls.at(-1)).toEqual({
      method: 'POST',
      url: '/api/characters',
      body: { name: 'Someone', tagline: 'A keeper of gulls.' },
    });
    expect(screen.queryByText(copy.all.sketchesEmpty)).not.toBeInTheDocument();

    // Without a line, the body carries only the name.
    fireEvent.change(within(form).getByLabelText(copy.all.start.nameLabel), { target: { value: 'Another' } });
    fireEvent.click(within(form).getByRole('button', { name: copy.all.start.submit }));
    await waitFor(() => expect(within(list).getAllByRole('link')).toHaveLength(2));
    expect(api.calls.at(-1)).toEqual({ method: 'POST', url: '/api/characters', body: { name: 'Another' } });
  });

  it('refuses a blank name locally, and shows the server’s refusal otherwise', async () => {
    api = fakeApi([]);
    renderAt('/characters');
    await screen.findByText(copy.all.sketchesEmpty);
    const form = screen.getByRole('form', { name: copy.all.start.heading });
    fireEvent.change(within(form).getByLabelText(copy.all.start.nameLabel), { target: { value: '   ' } });
    fireEvent.click(within(form).getByRole('button', { name: copy.all.start.submit }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('A character needs a name.');
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0);

    api.failAt('/api/characters', { status: 500, body: { error: 'Could not save the character.' } });
    fireEvent.change(within(form).getByLabelText(copy.all.start.nameLabel), { target: { value: 'Fine' } });
    fireEvent.click(within(form).getByRole('button', { name: copy.all.start.submit }));
    await waitFor(() =>
      expect(within(form).getByRole('alert')).toHaveTextContent('Could not save the character.'),
    );
  });

  it('links back to the workshop and keeps the promise', async () => {
    api = fakeApi([]);
    renderAt('/characters');
    await screen.findByText(copy.all.sketchesEmpty);
    expect(screen.getByRole('link', { name: /the workshop/i })).toHaveAttribute('href', '/#tools');
    expect(screen.getAllByText(/never sends them to an AI service/i).length).toBeGreaterThanOrEqual(1);
  });

  it('shows the out-of-reach notice when no backend answers, and the server’s message on other failures', async () => {
    api = fakeApi([]);
    api.fail('unreachable');
    renderAt('/characters');
    expect(
      await screen.findByRole('heading', { level: 2, name: stories.unreachable.heading }),
    ).toBeInTheDocument();
    api.fail({ status: 500, body: { error: 'Could not read the characters.' } });
    fireEvent.click(screen.getByRole('button', { name: stories.unreachable.retry }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the characters.');
  });

  it('has no axe violations with everyone loaded', async () => {
    const mist = makeStory({ title: 'Mist' });
    api = fakeApi([mist], [makeCharacter(mist.id, { name: 'Wren' }), makeCharacter(null, { name: 'Idea' })]);
    const { container } = renderAt('/characters');
    within(await sketches()).getByRole('list', { name: copy.all.sketchesHeading });
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
