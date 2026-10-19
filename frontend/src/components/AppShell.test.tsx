import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { auth, primaryNav, site, tesni, tools } from '../content/site';
import { fakeApi, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

describe('AppShell', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('offers a skip link straight to the page content', () => {
    renderAt('/');
    const skip = screen.getByRole('link', { name: /skip to content/i });
    expect(skip).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
  });

  it('names the site in the header and links it home', () => {
    renderAt('/about');
    const brand = screen.getByRole('link', { name: `${site.name} home` });
    expect(brand).toHaveAttribute('href', '/');
  });

  it('puts the primary pages and every tool in the header navigation', () => {
    renderAt('/');
    const nav = within(screen.getByRole('navigation', { name: 'Main' }));
    for (const link of primaryNav)
      expect(nav.getByRole('link', { name: link.label })).toHaveAttribute('href', link.to);
    for (const tool of tools)
      expect(nav.getByRole('link', { name: tool.name })).toHaveAttribute('href', `/${tool.slug}`);
  });

  it('marks the current page in the navigation', () => {
    renderAt('/about');
    const nav = within(screen.getByRole('navigation', { name: 'Main' }));
    expect(nav.getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page');
    expect(nav.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('repeats the links in the footer with the promise and the note', () => {
    renderAt('/');
    const footer = within(screen.getByRole('contentinfo'));
    expect(footer.getAllByRole('link')).toHaveLength(primaryNav.length + tools.length);
    expect(footer.getByText(site.promise)).toBeInTheDocument();
    expect(footer.getByText(site.footerNote)).toBeInTheDocument();
  });

  it('opens the menu sheet from the Menu button and closes it from its close button', () => {
    const { container } = renderAt('/');
    const dialog = container.querySelector<HTMLDialogElement>('dialog[aria-label="Menu"]')!;
    expect(dialog).not.toHaveAttribute('open');
    fireEvent.click(screen.getByRole('button', { name: /^menu$/i }));
    expect(dialog).toHaveAttribute('open');
    fireEvent.click(screen.getByRole('button', { name: /close menu/i }));
    expect(dialog).not.toHaveAttribute('open');
  });

  it('has no axe violations with the menu sheet open', async () => {
    const { container } = renderAt('/');
    fireEvent.click(screen.getByRole('button', { name: /^menu$/i }));
    expect(container.querySelector('dialog[aria-label="Menu"]')).toHaveAttribute('open');
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  it('closes the sheet on a tap outside it, but not on a tap inside', () => {
    const { container } = renderAt('/');
    const dialog = container.querySelector<HTMLDialogElement>('dialog[aria-label="Menu"]')!;
    fireEvent.click(screen.getByRole('button', { name: /^menu$/i }));
    fireEvent.click(within(dialog).getByText('Workshop')); // inside the sheet
    expect(dialog).toHaveAttribute('open');
    fireEvent.click(dialog); // the dimmed backdrop is the dialog element itself
    expect(dialog).not.toHaveAttribute('open');
  });

  it('closes the sheet and scrolls to the top when the reader navigates', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const { container } = renderAt('/');
    const dialog = container.querySelector<HTMLDialogElement>('dialog[aria-label="Menu"]')!;
    fireEvent.click(screen.getByRole('button', { name: /^menu$/i }));
    fireEvent.click(within(dialog).getByRole('link', { name: 'About' }));
    expect(dialog).not.toHaveAttribute('open');
    expect(screen.getByRole('heading', { level: 1, name: /why booklife/i })).toBeInTheDocument();
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
  });

  describe('signing in and out', () => {
    let api: FakeApi;

    afterEach(() => {
      api?.restore();
    });

    const main = () => within(screen.getByRole('navigation', { name: 'Main' }));
    const sheet = () => within(document.querySelector<HTMLElement>('dialog[aria-label="Menu"]')!);

    it('offers Sign in in Jot’s place when no one is signed in, and no Sign out or Family', async () => {
      api = fakeApi();
      api.signedIn = false;
      renderAt('/about');
      expect(await screen.findByRole('link', { name: auth.header.signIn })).toHaveAttribute(
        'href',
        '/sign-in',
      );
      expect(screen.queryByRole('button', { name: 'Jot' })).not.toBeInTheDocument();
      expect(main().queryByRole('button', { name: auth.header.signOut })).not.toBeInTheDocument();
      expect(main().queryByRole('link', { name: auth.header.family })).not.toBeInTheDocument();
    });

    it('offers Sign out, and Family only to the owner, in the header and the menu sheet', async () => {
      api = fakeApi();
      api.account.isOwner = false;
      api.account.displayName = 'Mum';
      const { unmount } = renderAt('/about');
      expect(await main().findByRole('button', { name: auth.header.signOut })).toBeInTheDocument();
      expect(main().queryByRole('link', { name: auth.header.family })).not.toBeInTheDocument();
      expect(sheet().getByText(`${auth.header.signedInAs} Mum`)).toBeInTheDocument();
      expect(sheet().getByRole('button', { name: auth.header.signOut, hidden: true })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Jot' })).toBeInTheDocument();
      unmount();
      api.restore();

      api = fakeApi();
      renderAt('/about');
      expect(await main().findByRole('link', { name: auth.header.family })).toHaveAttribute(
        'href',
        '/family',
      );
      expect(sheet().getByRole('link', { name: auth.header.family, hidden: true })).toHaveAttribute(
        'href',
        '/family',
      );
    });

    it('offers Tesni to someone signed in, on the home page only: in the header, and in the menu sheet', async () => {
      api = fakeApi();
      const { unmount } = renderAt('/');
      const call = await screen.findByRole('button', { name: tesni.call });
      expect(document.querySelector('[data-cat] > g')).toHaveAttribute('visibility', 'hidden');
      fireEvent.click(call);
      expect(screen.getByRole('button', { name: tesni.spray })).toBeInTheDocument();
      expect(document.querySelector('[data-cat] > g')).not.toHaveAttribute('visibility');
      fireEvent.click(screen.getByRole('button', { name: tesni.spray }));
      expect(screen.getByRole('button', { name: tesni.call })).toBeInTheDocument();
      // In the sheet too: a press there closes the sheet, so she is seen coming.
      const dialog = document.querySelector('dialog[aria-label="Menu"]')!;
      fireEvent.click(screen.getByRole('button', { name: /menu/i }));
      expect(dialog).toHaveAttribute('open');
      fireEvent.click(sheet().getByRole('button', { name: tesni.call, hidden: true }));
      expect(dialog).not.toHaveAttribute('open');
      expect(screen.getByRole('button', { name: tesni.spray })).toBeInTheDocument();
      unmount();
      api.restore();

      api = fakeApi();
      renderAt('/about');
      await main().findByRole('button', { name: auth.header.signOut });
      expect(screen.queryByRole('button', { name: /tesni/i, hidden: true })).not.toBeInTheDocument();
    });

    it('offers Tesni to no one signed out', async () => {
      api = fakeApi();
      api.signedIn = false;
      renderAt('/');
      await screen.findByRole('link', { name: auth.header.signIn });
      expect(screen.queryByRole('button', { name: /tesni/i, hidden: true })).not.toBeInTheDocument();
      expect(document.querySelector('[data-cat] > g')).toHaveAttribute('visibility', 'hidden');
    });

    it('signs out: ends the session, forgets the account, and goes home, even from a guarded page', async () => {
      api = fakeApi();
      const { router } = renderAt('/goals');
      fireEvent.click(await main().findByRole('button', { name: auth.header.signOut }));
      await waitFor(() => expect(router.state.location.pathname).toBe('/'));
      expect(api.calls).toContainEqual({ method: 'POST', url: '/api/auth/logout' });
      expect(await screen.findByRole('link', { name: auth.header.signIn })).toBeInTheDocument();
      expect(api.signedIn).toBe(false);
    });

    it('signs out on this page even when the workshop cannot be told', async () => {
      api = fakeApi();
      const { router } = renderAt('/about');
      const button = await main().findByRole('button', { name: auth.header.signOut });
      api.failAt('/api/auth/logout', 'unreachable');
      fireEvent.click(button);
      await waitFor(() => expect(router.state.location.pathname).toBe('/'));
      expect(await screen.findByRole('link', { name: auth.header.signIn })).toBeInTheDocument();
    });
  });
});
