import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SIGNED_OUT_EVENT } from '../lib/api';
import { fakeApi, type FakeApi } from '../test/fake-api';
import { useAccount, useStoriesTitle, useToolName } from './account-context';
import { AccountProvider } from './AccountProvider';

function Probe() {
  const { account, setAccount, status, ownerExists, signedOut } = useAccount();
  const title = useStoriesTitle();
  const toolName = useToolName();
  return (
    <div>
      <p data-testid="name">{account?.displayName ?? '(none)'}</p>
      <p data-testid="zone">{account?.timeZone ?? '(none)'}</p>
      <p data-testid="title">{title}</p>
      <p data-testid="tool">{toolName({ slug: 'stories', name: 'My Stories' })}</p>
      <p data-testid="other">{toolName({ slug: 'goals', name: 'Goals' })}</p>
      <p data-testid="status">{status}</p>
      <p data-testid="owner">{String(ownerExists)}</p>
      <button type="button" onClick={signedOut}>
        forget
      </button>
      <button
        type="button"
        onClick={() =>
          setAccount({
            id: 'x',
            displayName: 'Natahlia',
            timeZone: 'UTC',
            email: 'n@example.com',
            isOwner: true,
            createdAt: '2026-10-04',
            updatedAt: '2026-10-04',
          })
        }
      >
        rename
      </button>
    </div>
  );
}

describe('AccountProvider', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  it('loads the account once and names the shelf after the writer', async () => {
    api = fakeApi([]);
    api.account.displayName = 'Natahlia';
    render(
      <AccountProvider>
        <Probe />
      </AccountProvider>,
    );
    expect(screen.getByTestId('title')).toHaveTextContent('My Stories');
    await waitFor(() => expect(screen.getByTestId('name')).toHaveTextContent('Natahlia'));
    expect(screen.getByTestId('title')).toHaveTextContent('Natahlia’s Stories');
    expect(screen.getByTestId('tool')).toHaveTextContent('Natahlia’s Stories');
    expect(screen.getByTestId('other')).toHaveTextContent('Goals');
    expect(api.calls.filter((c) => c.url === '/api/auth/session')).toHaveLength(1);
    expect(screen.getByTestId('status')).toHaveTextContent('signed-in');
  });

  it('knows when no one is signed in, and whether the workshop has been claimed', async () => {
    api = fakeApi([]);
    api.signedIn = false;
    api.ownerExists = false;
    render(
      <AccountProvider>
        <Probe />
      </AccountProvider>,
    );
    expect(screen.getByTestId('status')).toHaveTextContent('loading');
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'));
    expect(screen.getByTestId('owner')).toHaveTextContent('false');
    expect(screen.getByTestId('name')).toHaveTextContent('(none)');
    // Signing in (here: setting up) is the provider's to follow.
    act(() => {
      screen.getByRole('button', { name: 'rename' }).click();
    });
    expect(screen.getByTestId('status')).toHaveTextContent('signed-in');
    expect(screen.getByTestId('owner')).toHaveTextContent('true');
  });

  it('forgets the account when the API says no one is signed in, or when told', async () => {
    api = fakeApi([]);
    render(
      <AccountProvider>
        <Probe />
      </AccountProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-in'));
    act(() => {
      window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
    });
    expect(screen.getByTestId('status')).toHaveTextContent('signed-out');
    expect(screen.getByTestId('name')).toHaveTextContent('(none)');
    act(() => {
      screen.getByRole('button', { name: 'rename' }).click();
    });
    act(() => {
      screen.getByRole('button', { name: 'forget' }).click();
    });
    expect(screen.getByTestId('status')).toHaveTextContent('signed-out');
  });

  it('keeps "My Stories" for the seeded name, and when the backend is away', async () => {
    api = fakeApi([]);
    const { unmount } = render(
      <AccountProvider>
        <Probe />
      </AccountProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('name')).toHaveTextContent('Local writer'));
    expect(screen.getByTestId('title')).toHaveTextContent('My Stories');
    unmount();

    api.fail('unreachable');
    render(
      <AccountProvider>
        <Probe />
      </AccountProvider>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId('name')).toHaveTextContent('(none)');
    expect(screen.getByTestId('title')).toHaveTextContent('My Stories');
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unreachable'));
  });

  it('follows a saved account at once', async () => {
    api = fakeApi([]);
    render(
      <AccountProvider>
        <Probe />
      </AccountProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('name')).toHaveTextContent('Local writer'));
    act(() => {
      screen.getByRole('button', { name: 'rename' }).click();
    });
    expect(screen.getByTestId('title')).toHaveTextContent('Natahlia’s Stories');
  });

  describe('the time zone', () => {
    /** Makes the browser say it runs in `timeZone` (or say nothing). */
    function browserIn(timeZone: string | undefined) {
      vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(
        () => ({ resolvedOptions: () => ({ timeZone }) }) as unknown as Intl.DateTimeFormat,
      );
    }
    const patches = () => api.calls.filter((c) => c.method === 'PATCH');

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('tells the server the browser’s zone once, when the account has another', async () => {
      api = fakeApi([]);
      api.account.timeZone = 'UTC';
      browserIn('Europe/London');
      render(
        <AccountProvider>
          <Probe />
        </AccountProvider>,
      );
      await waitFor(() => expect(api.account.timeZone).toBe('Europe/London'));
      expect(patches()).toEqual([
        { method: 'PATCH', url: '/api/account', body: { timeZone: 'Europe/London' } },
      ]);
      expect(screen.getByTestId('zone')).toHaveTextContent('Europe/London');
    });

    it('says nothing when the zones agree, or the browser will not say', async () => {
      api = fakeApi([]);
      api.account.timeZone = 'Europe/London';
      browserIn('Europe/London');
      const { unmount } = render(
        <AccountProvider>
          <Probe />
        </AccountProvider>,
      );
      await waitFor(() => expect(screen.getByTestId('zone')).toHaveTextContent('Europe/London'));
      unmount();
      browserIn(undefined);
      render(
        <AccountProvider>
          <Probe />
        </AccountProvider>,
      );
      await waitFor(() => expect(screen.getByTestId('zone')).toHaveTextContent('Europe/London'));
      vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
        throw new RangeError('no Intl here');
      });
      render(
        <AccountProvider>
          <Probe />
        </AccountProvider>,
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(patches()).toEqual([]);
    });

    it('keeps the account’s zone when the server refuses the browser’s', async () => {
      api = fakeApi([]);
      api.account.timeZone = 'UTC';
      browserIn('Nowhere/At_All');
      render(
        <AccountProvider>
          <Probe />
        </AccountProvider>,
      );
      await waitFor(() => expect(patches()).toHaveLength(1));
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.getByTestId('zone')).toHaveTextContent('UTC');
      expect(screen.getByTestId('title')).toHaveTextContent('My Stories');
    });

    it('drops a late answer once the provider has gone, whichever answer it was', async () => {
      api = fakeApi([]);
      api.account.timeZone = 'UTC';
      browserIn('Asia/Kolkata');
      // Hold every answer back until the test lets it go.
      const answered = globalThis.fetch;
      const held: Array<() => void> = [];
      vi.stubGlobal(
        'fetch',
        (...args: Parameters<typeof fetch>) =>
          new Promise<Response>((resolve) => held.push(() => resolve(answered(...args)))),
      );
      const release = async () => {
        await act(async () => {
          held.splice(0).forEach((go) => go());
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
      };

      // The account arrives after the provider has gone: nothing is set, nothing is sent.
      const first = render(
        <AccountProvider>
          <Probe />
        </AccountProvider>,
      );
      first.unmount();
      await release();
      expect(patches()).toEqual([]);

      // The zone's answer arrives after the provider has gone: the server has it, the page does not care.
      const second = render(
        <AccountProvider>
          <Probe />
        </AccountProvider>,
      );
      await release(); // the account
      await waitFor(() => expect(held).toHaveLength(1)); // the PATCH, held
      second.unmount();
      await release();
      expect(patches()).toHaveLength(1);
      expect(api.account.timeZone).toBe('Asia/Kolkata');
    });
  });

  it('is harmless outside a provider', () => {
    render(<Probe />);
    expect(screen.getByTestId('title')).toHaveTextContent('My Stories');
  });
});
