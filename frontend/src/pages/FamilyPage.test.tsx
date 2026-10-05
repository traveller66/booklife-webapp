import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { auth } from '../content/site';
import type { Member } from '../lib/auth';
import { fakeApi, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

const copy = auth.family;
const OWNER = '00000000-0000-4000-8000-000000000001';
const MUM = '00000000-0000-4000-8000-0000000000aa';
const member = (overrides: Partial<Member>): Member => ({
  id: OWNER,
  displayName: 'Rick',
  email: 'writer@example.com',
  isOwner: true,
  joinedAt: '2026-10-03T20:00:00.000Z',
  lastSignedInAt: '2026-10-05T20:00:00.000Z',
  ...overrides,
});

const region = (name: string) => within(screen.getByRole('region', { name }));
const inviteForm = () => within(screen.getByRole('form', { name: copy.inviteHeading }));

describe('FamilyPage', () => {
  let api: FakeApi;
  const writeText = vi.fn<(text: string) => Promise<void>>();

  beforeEach(() => {
    writeText.mockReset().mockResolvedValue();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  });

  afterEach(() => {
    api?.restore();
  });

  async function open() {
    api = fakeApi();
    api.account.displayName = 'Rick';
    api.family.members = [
      member({}),
      member({ id: MUM, displayName: 'Mum', email: 'mum@example.com', isOwner: false, lastSignedInAt: null }),
    ];
    const view = renderAt('/family');
    await screen.findByRole('heading', { level: 2, name: copy.membersHeading });
    return view;
  }

  it('shows the owner the family, the owner first, and how much room is left', async () => {
    await open();
    const members = region(copy.membersHeading);
    const rows = members.getAllByRole('listitem');
    expect(within(rows[0]!).getByText('Rick')).toBeInTheDocument();
    expect(within(rows[0]!).getByText(`(${copy.you})`)).toBeInTheDocument();
    expect(within(rows[0]!).getByText(copy.owner)).toBeInTheDocument();
    expect(within(rows[1]!).getByText('mum@example.com')).toBeInTheDocument();
    expect(within(rows[1]!).getByText(copy.never, { exact: false })).toBeInTheDocument();
    expect(within(rows[1]!).queryByText(copy.owner)).not.toBeInTheDocument();
    expect(screen.getByText(copy.waitingEmpty)).toBeInTheDocument();
    const meter = screen.getByRole('meter', { name: copy.storageHeading });
    expect(meter).toHaveAttribute('value', '9437184');
    expect(meter).toHaveAttribute('max', '536870912');
    expect(screen.getByText('9.0 MB')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: copy.back })).toHaveAttribute('href', '/stories');
  });

  it('makes an invite link to send, copies it, and lists it as waiting until cancelled', async () => {
    await open();
    fireEvent.change(inviteForm().getByLabelText(copy.noteLabel), { target: { value: ' Sam ' } });
    fireEvent.click(inviteForm().getByRole('button', { name: copy.inviteSubmit }));
    const link = await screen.findByRole('region', { name: copy.linkHeading });
    const field = within(link).getByLabelText(copy.linkLabel);
    expect(field).toHaveValue(`${window.location.origin}/join#${'1'.padStart(43, 'c')}`);
    expect(within(link).getByText(copy.linkJoin)).toBeInTheDocument();
    expect(inviteForm().getByLabelText(copy.noteLabel)).toHaveValue('');
    fireEvent.click(within(link).getByRole('button', { name: copy.copy }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith((field as HTMLInputElement).value));
    expect(await within(link).findByText(copy.copied)).toBeInTheDocument();
    expect(api.calls).toContainEqual({
      method: 'POST',
      url: '/api/family/invites',
      body: { purpose: 'join', note: ' Sam ' },
    });

    const waiting = await screen.findByRole('button', { name: `${copy.cancel}: ${copy.joinFor}: Sam` });
    expect(screen.getByText(`${copy.joinFor}: Sam`)).toBeInTheDocument();
    fireEvent.click(waiting);
    expect(await screen.findByText(copy.waitingEmpty)).toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'DELETE' && c.url.startsWith('/api/family/invites/'))).toBe(
      true,
    );
  });

  it('selects the link for copying by hand when there is no clipboard to write to', async () => {
    writeText.mockRejectedValue(new Error('not allowed'));
    await open();
    fireEvent.click(inviteForm().getByRole('button', { name: copy.inviteSubmit }));
    const link = await screen.findByRole('region', { name: copy.linkHeading });
    const field = within(link).getByLabelText(copy.linkLabel) as HTMLInputElement;
    await act(async () => {
      fireEvent.click(within(link).getByRole('button', { name: copy.copy }));
    });
    expect(document.activeElement === field || field.selectionEnd === field.value.length).toBe(true);
    expect(within(link).queryByText(copy.copied)).not.toBeInTheDocument();
    fireEvent.focus(field);
  });

  it('makes a reset link for one person, and lists it under their name', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: `${copy.resetLink} for Mum` }));
    const link = await screen.findByRole('region', { name: copy.linkHeading });
    expect(within(link).getByLabelText(copy.linkLabel)).toHaveValue(
      `${window.location.origin}/reset#${'1'.padStart(43, 'c')}`,
    );
    expect(within(link).getByText(copy.linkReset)).toBeInTheDocument();
    expect(await screen.findByText(`${copy.resetFor} Mum`)).toBeInTheDocument();
    expect(api.calls).toContainEqual({
      method: 'POST',
      url: '/api/family/invites',
      body: { purpose: 'reset', accountId: MUM },
    });
  });

  it('shows a refusal to make or cancel a link, and keeps the page', async () => {
    await open();
    api.failAt('/api/family/invites', { status: 400, body: { error: 'A note is at most 80 characters.' } });
    fireEvent.click(inviteForm().getByRole('button', { name: copy.inviteSubmit }));
    expect(await inviteForm().findByRole('alert')).toHaveTextContent('A note is at most 80 characters.');
    fireEvent.click(screen.getByRole('button', { name: `${copy.resetLink} for Mum` }));
    expect(
      await screen.findByText('A note is at most 80 characters.', { selector: 'p.alert:not(form p)' }),
    ).toBeInTheDocument();
  });

  it('shows a refusal to cancel a link', async () => {
    await open();
    fireEvent.click(inviteForm().getByRole('button', { name: copy.inviteSubmit }));
    const cancel = await screen.findByRole('button', { name: `${copy.cancel}: ${copy.joinFor}` });
    const id = api.family.invites[0]!.id;
    api.failAt(`/api/family/invites/${id}`, { status: 404, body: { error: 'No such link is waiting.' } });
    fireEvent.click(cancel);
    expect(await screen.findByText('No such link is waiting.')).toBeInTheDocument();
  });

  it('tells anyone but the owner it is the owner’s', async () => {
    api = fakeApi();
    api.account.isOwner = false;
    renderAt('/family');
    expect(await screen.findByText(copy.notOwner)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: copy.inviteHeading })).not.toBeInTheDocument();
  });

  it('says when the workshop is out of reach, and shows any other failure', async () => {
    api = fakeApi();
    api.failAt('/api/family', 'unreachable');
    const { unmount } = renderAt('/family');
    expect(await screen.findByRole('heading', { name: /out of reach/i })).toBeInTheDocument();
    unmount();
    api.failAt('/api/family', { status: 500, body: { error: 'Could not read the family.' } });
    renderAt('/family');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the family.');
  });

  it('has no axe violations with a link shown', async () => {
    const { container } = await open();
    fireEvent.click(inviteForm().getByRole('button', { name: copy.inviteSubmit }));
    await screen.findByRole('region', { name: copy.linkHeading });
    await screen.findByRole('button', { name: `${copy.cancel}: ${copy.joinFor}` });
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
