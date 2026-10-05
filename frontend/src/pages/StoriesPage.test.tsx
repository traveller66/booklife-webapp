import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { stories as copy } from '../content/site';
import { ApiError } from '../lib/api';
import { describeError } from '../lib/describe-error';
import { fakeApi, makeStory, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

/** The shelf section only: the header and footer have lists of their own. */
const shelf = (name: string = copy.views.shelf) => within(screen.getByRole('region', { name }));

describe('StoriesPage', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  it('shows the shelf newest first, with each story linked', async () => {
    api = fakeApi([
      makeStory({ title: 'Newest' }),
      makeStory({ title: 'Older', kind: 'short_story', status: 'revising' }),
    ]);
    renderAt('/stories');
    expect(screen.getByRole('heading', { level: 1, name: copy.heading })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(copy.loading);
    const list = await shelf().findByRole('list', {}, { timeout: 2000 });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((li) => li.querySelector('a')?.textContent)).toEqual([
      expect.stringContaining('Newest'),
      expect.stringContaining('Older'),
    ]);
    expect(within(items[1]!).getByText('Short story')).toBeInTheDocument();
    expect(within(items[1]!).getByText('Revising')).toBeInTheDocument();
    expect(api.calls[0]).toEqual({ method: 'GET', url: '/api/stories' });
  });

  it('says the shelf is empty when it is', async () => {
    api = fakeApi([]);
    renderAt('/stories');
    expect(await screen.findByText(copy.empty.shelf)).toBeInTheDocument();
    expect(shelf().queryByRole('list')).not.toBeInTheDocument();
  });

  it('adds a story from the form and puts it at the top, clearing the title field', async () => {
    api = fakeApi([makeStory({ title: 'Already there' })]);
    renderAt('/stories');
    await shelf().findByRole('list');
    const title = screen.getByLabelText(copy.newStory.titleLabel);
    fireEvent.change(title, { target: { value: '  The Mossy Glade  ' } });
    fireEvent.change(screen.getByLabelText(copy.newStory.kindLabel), { target: { value: 'childrens_book' } });
    fireEvent.click(screen.getByRole('button', { name: copy.newStory.submit }));
    await waitFor(() => expect(shelf().getAllByRole('listitem')).toHaveLength(2));
    const first = shelf().getAllByRole('listitem')[0]!;
    expect(within(first).getByText('The Mossy Glade')).toBeInTheDocument();
    expect(within(first).getByText('Children’s book')).toBeInTheDocument();
    expect(title).toHaveValue('');
    expect(api.calls.at(-1)).toEqual({
      method: 'POST',
      url: '/api/stories',
      body: { title: 'The Mossy Glade', kind: 'childrens_book' },
    });
  });

  it('refuses an empty title without asking the server, and shows the server’s issues when it refuses', async () => {
    api = fakeApi([]);
    renderAt('/stories');
    await screen.findByText(copy.empty.shelf);
    fireEvent.change(screen.getByLabelText(copy.newStory.titleLabel), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: copy.newStory.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A story needs a title.');
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0);

    api.fail({ status: 400, body: { error: 'Refused.', issues: [{ path: 'title', message: 'Too long.' }] } });
    fireEvent.change(screen.getByLabelText(copy.newStory.titleLabel), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: copy.newStory.submit }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Too long.'));
  });

  it('switches between the shelf and what is put away', async () => {
    api = fakeApi([
      makeStory({ title: 'On the shelf' }),
      makeStory({ title: 'Put away one', archivedAt: '2026-10-01T00:00:00.000Z' }),
    ]);
    renderAt('/stories');
    await screen.findByText('On the Shelf', { selector: 'a span' });
    expect(screen.queryByText('Put Away One')).not.toBeInTheDocument();
    const show = screen.getByRole('group', { name: 'Show' });
    expect(within(show).getByRole('button', { name: copy.views.shelf })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(within(show).getByRole('button', { name: copy.views.archived }));
    expect(await screen.findByText('Put Away One')).toBeInTheDocument();
    expect(screen.queryByText('On the Shelf', { selector: 'a span' })).not.toBeInTheDocument();
    expect(within(show).getByRole('button', { name: copy.views.archived })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(api.calls.at(-1)?.url).toBe('/api/stories?archived=true');
    fireEvent.click(within(show).getByRole('button', { name: copy.views.shelf }));
    await screen.findByText('On the Shelf', { selector: 'a span' });
  });

  it('says nothing has been put away when the archive is empty', async () => {
    api = fakeApi([makeStory()]);
    renderAt('/stories');
    await shelf().findByRole('list');
    fireEvent.click(screen.getByRole('button', { name: copy.views.archived }));
    expect(await screen.findByText(copy.empty.archived)).toBeInTheDocument();
  });

  it('shows the out-of-reach notice when no backend answers, and tries again on request', async () => {
    api = fakeApi([makeStory({ title: 'Back again' })]);
    api.fail('unreachable');
    renderAt('/stories');
    expect(
      await screen.findByRole('heading', { level: 2, name: copy.unreachable.heading }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.newStory.submit })).toBeDisabled();
    api.fail('ok');
    fireEvent.click(screen.getByRole('button', { name: copy.unreachable.retry }));
    expect(await screen.findByText('Back Again')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.newStory.submit })).toBeEnabled();
  });

  it('treats a static host answering with the page itself as out of reach', async () => {
    api = fakeApi([]);
    api.fail('html');
    renderAt('/stories');
    expect(
      await screen.findByRole('heading', { level: 2, name: copy.unreachable.heading }),
    ).toBeInTheDocument();
  });

  it('shows the server’s own message when it answers with a problem', async () => {
    api = fakeApi([]);
    api.fail({ status: 500, body: { error: 'Could not read the shelf.' } });
    renderAt('/stories');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the shelf.');
  });

  it('renders a hostile title as text', async () => {
    api = fakeApi([makeStory({ title: '<script>alert(1)</script>' })]);
    renderAt('/stories');
    expect(await screen.findByText('<Script>alert(1)</script>')).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
  });
});

describe('describe (the words for a failed save)', () => {
  it('prefers the issues, then the message, then a plain fallback', () => {
    expect(
      describeError(
        new ApiError('invalid', 'Refused.', [
          { path: 'a', message: 'One.' },
          { path: 'b', message: 'Two.' },
        ]),
      ),
    ).toBe('One. Two.');
    expect(describeError(new ApiError('refused', 'Too many requests.'))).toBe('Too many requests.');
    expect(describeError(new ApiError('unreachable', 'x'))).toContain(copy.unreachable.heading);
    expect(describeError(new Error('boom'))).toBe('boom');
    expect(describeError(new Error(''))).toBe('Something went wrong.');
    expect(describeError('what')).toBe('Something went wrong.');
  });
});
