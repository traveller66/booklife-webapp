import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { auth, stories } from '../content/site';
import { fakeApi, makeStory, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

describe('RequireSignIn', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  it('sends a signed-out visitor to sign in, remembering the whole address, and back after', async () => {
    api = fakeApi([makeStory({ title: 'Mist' })]);
    api.signedIn = false;
    const { router } = renderAt('/art?story=1#add-picture');
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'));
    expect(router.state.location.search).toBe(`?next=${encodeURIComponent('/art?story=1#add-picture')}`);
    await screen.findByRole('form', { name: auth.signIn.heading });
    fireEvent.change(screen.getByLabelText(auth.fields.email), { target: { value: 'writer@example.com' } });
    fireEvent.change(screen.getByLabelText(auth.fields.password), {
      target: { value: 'a long family password' },
    });
    fireEvent.click(screen.getByRole('button', { name: auth.signIn.submit }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/art'));
    expect(router.state.location.search).toBe('?story=1');
  });

  it('lets a signed-in writer through, and sends them to sign in when a session ends mid-visit', async () => {
    api = fakeApi([makeStory({ title: 'Mist' })]);
    const { router } = renderAt('/stories');
    expect(await screen.findByRole('link', { name: /Mist/ })).toBeInTheDocument();
    api.signedIn = false;
    await act(async () => {
      await router.navigate('/notebook');
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'));
    expect(router.state.location.search).toBe('?next=%2Fnotebook');
  });

  it('leaves the open pages open', async () => {
    for (const path of ['/', '/about', '/sign-in', '/no-such-page']) {
      api = fakeApi();
      api.signedIn = false;
      const { router, unmount } = renderAt(path);
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(router.state.location.pathname, path).toBe(path);
      unmount();
      api.restore();
    }
  });

  it('turns no one away when there is no workshop to ask: the page says it is out of reach', async () => {
    api = fakeApi();
    api.fail('unreachable');
    const { router } = renderAt('/stories');
    expect(await screen.findByRole('heading', { name: /out of reach/i })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/stories');
    expect(screen.getByRole('heading', { level: 1, name: stories.heading })).toBeInTheDocument();
  });
});
