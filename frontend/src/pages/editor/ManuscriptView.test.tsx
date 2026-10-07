import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { editor } from '../../content/site';
import { fakeApi, makeChapter, makeScene, makeStory, type FakeApi } from '../../test/fake-api';
import { renderAt } from '../../test/render';

const copy = editor.manuscript;

describe('ManuscriptView', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  /** A story with two chapters, the first holding two scenes. */
  function book() {
    const story = makeStory({ title: 'Mist' });
    const one = makeChapter(story.id, { position: 1, title: 'One', summary: 'In which Wren waits.' });
    const two = makeChapter(story.id, { position: 2 });
    const a = makeScene(one, { position: 1, title: 'The lane', body: 'one two three' });
    const b = makeScene(one, { position: 2, body: 'four' });
    api = fakeApi({ stories: [story], chapters: [one, two], scenes: [a, b] });
    return { story, one, two, a, b };
  }

  const open = async (storyId: string) => {
    const rendered = renderAt(`/stories/${storyId}/manuscript`);
    await screen.findByRole('heading', { level: 2, name: copy.heading });
    return rendered;
  };

  it('lists chapters in order, each with its scenes as links to the writing page', async () => {
    const { story, one, a, b } = book();
    await open(story.id);
    await screen.findByRole('heading', { level: 3, name: 'One' });
    const chapters = screen.getAllByRole('heading', { level: 3 });
    expect(chapters.map((h) => h.textContent)).toEqual([
      'One',
      'Chapter 2',
      copy.add.heading,
      copy.download.heading,
    ]);
    const first = screen.getByRole('listitem', { name: 'One' });
    expect(within(first).getByText('In which Wren waits.')).toBeInTheDocument();
    expect(within(first).getByText('4 words')).toBeInTheDocument();
    const links = within(first).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['The Lane3 words', 'Scene 21 word', copy.readAsOne]);
    expect(links[0]).toHaveAttribute('href', `/stories/${story.id}/write/${a.id}`);
    expect(links[1]).toHaveAttribute('href', `/stories/${story.id}/write/${b.id}`);
    // The whole chapter on one page (step 29b), for a chapter with scenes to read.
    expect(links[2]).toHaveAccessibleName(`${copy.readAsOne}: One`);
    expect(links[2]).toHaveAttribute('href', `/stories/${story.id}/chapters/${one.id}`);
    const empty = screen.getByRole('listitem', { name: 'Chapter 2' });
    expect(within(empty).getByText(copy.noScenes)).toBeInTheDocument();
    expect(
      within(empty).queryByRole('link', { name: `${copy.readAsOne}: Chapter 2` }),
    ).not.toBeInTheDocument();
    expect(within(first).getByRole('button', { name: `${copy.moveUp}: One` })).toBeDisabled();
    expect(within(first).getByRole('button', { name: `${copy.moveDown}: One` })).toBeEnabled();
  });

  it('says when there are no chapters, and adds the first one', async () => {
    const story = makeStory();
    api = fakeApi([story]);
    await open(story.id);
    expect(await screen.findByText(copy.empty)).toBeInTheDocument();
    // Nothing to download yet; the offer comes with the first chapter.
    expect(screen.queryByRole('heading', { name: copy.download.heading })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(copy.add.titleLabel), { target: { value: '  First Light ' } });
    fireEvent.click(screen.getByRole('button', { name: copy.add.submit }));
    expect(await screen.findByRole('heading', { level: 3, name: 'First Light' })).toBeInTheDocument();
    expect(screen.getByLabelText(copy.add.titleLabel)).toHaveValue('');
    expect(api.calls).toContainEqual({
      method: 'POST',
      url: `/api/stories/${story.id}/chapters`,
      body: { title: 'First Light' },
    });
    expect(screen.queryByText(copy.empty)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: copy.download.heading })).toBeInTheDocument();
    // The rail follows.
    expect(screen.getByText('1 chapter')).toBeInTheDocument();
  });

  it('moves a chapter down and a scene down, through the order routes', async () => {
    const { story, one, two, a, b } = book();
    await open(story.id);
    await screen.findByRole('heading', { level: 3, name: 'One' });
    fireEvent.click(screen.getByRole('button', { name: `${copy.moveDown}: One` }));
    await waitFor(() =>
      expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
        'Chapter 1',
        'One',
        copy.add.heading,
        copy.download.heading,
      ]),
    );
    expect(api.calls).toContainEqual({
      method: 'PUT',
      url: `/api/stories/${story.id}/chapters/order`,
      body: { order: [two.id, one.id] },
    });
    fireEvent.click(screen.getByRole('button', { name: `${copy.moveDown}: The Lane` }));
    await waitFor(() =>
      expect(
        within(screen.getByRole('listitem', { name: 'One' }))
          .getAllByRole('link')
          .map((l) => l.textContent),
      ).toEqual(['Scene 11 word', 'The Lane3 words', copy.readAsOne]),
    );
    expect(api.calls).toContainEqual({
      method: 'PUT',
      url: `/api/chapters/${one.id}/scenes/order`,
      body: { order: [b.id, a.id] },
    });
  });

  it('edits a chapter’s title and summary in place', async () => {
    const { story, two } = book();
    await open(story.id);
    const card = await screen.findByRole('listitem', { name: 'Chapter 2' });
    fireEvent.click(within(card).getByRole('button', { name: copy.edit }));
    fireEvent.change(within(card).getByLabelText(copy.titleLabel), { target: { value: 'Two' } });
    fireEvent.change(within(card).getByLabelText(copy.summaryLabel), { target: { value: 'Ash arrives.' } });
    fireEvent.click(within(card).getByRole('button', { name: copy.save }));
    expect(await screen.findByRole('heading', { level: 3, name: 'Two' })).toBeInTheDocument();
    expect(screen.getByText('Ash arrives.')).toBeInTheDocument();
    expect(api.calls).toContainEqual({
      method: 'PATCH',
      url: `/api/chapters/${two.id}`,
      body: { title: 'Two', summary: 'Ash arrives.' },
    });
    expect(within(card).queryByLabelText(copy.titleLabel)).not.toBeInTheDocument();
  });

  it('adds a scene and opens it on the writing page', async () => {
    const { story, two } = book();
    const { router } = await open(story.id);
    const card = await screen.findByRole('listitem', { name: 'Chapter 2' });
    fireEvent.click(within(card).getByRole('button', { name: copy.addScene }));
    await waitFor(() =>
      expect(router.state.location.pathname).toMatch(new RegExp(`^/stories/${story.id}/write/`)),
    );
    expect(api.calls).toContainEqual({ method: 'POST', url: `/api/chapters/${two.id}/scenes`, body: {} });
    expect(api.scenes.filter((s) => s.chapterId === two.id)).toHaveLength(1);
  });

  it('deletes a scene and a chapter after a confirmation, and can be talked out of it', async () => {
    const { story, one, a } = book();
    await open(story.id);
    await screen.findByRole('heading', { level: 3, name: 'One' });
    fireEvent.click(screen.getByRole('button', { name: `${copy.deleteScene}: The Lane` }));
    const dialog = screen.getByRole('dialog', { name: copy.confirmScene.heading });
    expect(dialog).toHaveAttribute('open');
    fireEvent.click(within(dialog).getByRole('button', { name: copy.confirmScene.cancel }));
    expect(dialog).not.toHaveAttribute('open');
    expect(api.scenes.map((s) => s.id)).toContain(a.id);

    fireEvent.click(screen.getByRole('button', { name: `${copy.deleteScene}: The Lane` }));
    fireEvent.click(within(dialog).getByRole('button', { name: copy.confirmScene.confirm }));
    await waitFor(() => expect(screen.queryByRole('link', { name: /the lane/i })).not.toBeInTheDocument());
    expect(api.calls).toContainEqual({ method: 'DELETE', url: `/api/scenes/${a.id}` });

    fireEvent.click(screen.getByRole('button', { name: `${copy.deleteChapter}: One` }));
    const chapterDialog = screen.getByRole('dialog', { name: copy.confirmChapter.heading });
    fireEvent.click(within(chapterDialog).getByRole('button', { name: copy.confirmChapter.confirm }));
    await waitFor(() =>
      expect(screen.queryByRole('heading', { level: 3, name: 'One' })).not.toBeInTheDocument(),
    );
    expect(api.calls).toContainEqual({ method: 'DELETE', url: `/api/chapters/${one.id}` });
    expect(api.scenes.filter((s) => s.chapterId === one.id)).toEqual([]);
    expect(screen.getByText('1 chapter')).toBeInTheDocument();
  });

  it('shows a refusal in the server’s words and keeps the tree as it was', async () => {
    const { story } = book();
    await open(story.id);
    await screen.findByRole('heading', { level: 3, name: 'One' });
    api.fail({
      status: 400,
      body: { error: 'Refused.', issues: [{ path: 'order', message: 'Not every chapter.' }] },
    });
    fireEvent.click(screen.getByRole('button', { name: `${copy.moveDown}: One` }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not every chapter.');
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'One',
      'Chapter 2',
      copy.add.heading,
      copy.download.heading,
    ]);
  });

  it('keeps hostile titles as text', async () => {
    const story = makeStory();
    const chapter = makeChapter(story.id, { title: '<img src=x onerror=alert(1)>' });
    api = fakeApi({
      stories: [story],
      chapters: [chapter],
      scenes: [makeScene(chapter, { title: '<b>b</b>' })],
    });
    await open(story.id);
    expect(
      await screen.findByRole('heading', { level: 3, name: '<Img Src=x Onerror=alert(1)>' }),
    ).toBeInTheDocument();
    // In the view and in the binder beside it, as text both times.
    expect(
      within(screen.getByRole('region', { name: copy.heading })).getByRole('link', { name: /<b>b<\/b>/i }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation', { name: 'The Book' })).getByText(/<b>b<\/b>/i),
    ).toBeInTheDocument();
    expect(document.querySelector('main img, main b')).toBeNull();
  });

  it('has no axe violations with chapters and scenes on the page', async () => {
    const { story } = book();
    const { container } = await open(story.id);
    await screen.findByRole('heading', { level: 3, name: 'One' });
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
