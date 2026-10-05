import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { primaryNav, site, tools } from '../content/site';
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
});
