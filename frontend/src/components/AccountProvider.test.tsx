import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeApi, type FakeApi } from '../test/fake-api';
import { useAccount, useStoriesTitle, useToolName } from './account-context';
import { AccountProvider } from './AccountProvider';

function Probe() {
  const { account, setAccount } = useAccount();
  const title = useStoriesTitle();
  const toolName = useToolName();
  return (
    <div>
      <p data-testid="name">{account?.displayName ?? '(none)'}</p>
      <p data-testid="title">{title}</p>
      <p data-testid="tool">{toolName({ slug: 'stories', name: 'My Stories' })}</p>
      <p data-testid="other">{toolName({ slug: 'goals', name: 'Goals' })}</p>
      <button
        type="button"
        onClick={() =>
          setAccount({ id: 'x', displayName: 'Natahlia', createdAt: '2026-10-04', updatedAt: '2026-10-04' })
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
    expect(api.calls.filter((c) => c.url === '/api/account')).toHaveLength(1);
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

  it('is harmless outside a provider', () => {
    render(<Probe />);
    expect(screen.getByTestId('title')).toHaveTextContent('My Stories');
  });
});
