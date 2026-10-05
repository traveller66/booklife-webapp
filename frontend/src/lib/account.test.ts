import { afterEach, describe, expect, it } from 'vitest';
import { fakeApi, type FakeApi } from '../test/fake-api';
import {
  DEFAULT_DISPLAY_NAME,
  getAccount,
  isDefaultName,
  possessive,
  storiesTitle,
  updateAccount,
} from './account';

describe('the account API functions', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  it('read the current account and change its name', async () => {
    api = fakeApi([]);
    const account = await getAccount();
    expect(account).toMatchObject({ displayName: DEFAULT_DISPLAY_NAME });
    expect(account.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(api.calls[0]).toEqual({ method: 'GET', url: '/api/account' });

    const renamed = await updateAccount('Natahlia');
    expect(renamed).toMatchObject({ id: account.id, displayName: 'Natahlia' });
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: '/api/account',
      body: { displayName: 'Natahlia' },
    });
    expect((await getAccount()).displayName).toBe('Natahlia');
  });

  it('pass the server’s refusal through', async () => {
    api = fakeApi([]);
    await expect(updateAccount('   ')).rejects.toMatchObject({
      kind: 'invalid',
      issues: [{ path: 'displayName', message: 'A name needs at least one letter.' }],
    });
  });
});

describe('isDefaultName', () => {
  it('is true for the seeded name, blank, or nothing', () => {
    expect(isDefaultName('Local writer')).toBe(true);
    expect(isDefaultName('  local WRITER ')).toBe(true);
    expect(isDefaultName('')).toBe(true);
    expect(isDefaultName('   ')).toBe(true);
    expect(isDefaultName('Natahlia')).toBe(false);
  });
});

describe('possessive', () => {
  it('adds ’s, or just ’ after an s', () => {
    expect(possessive('Natahlia')).toBe('Natahlia’s');
    expect(possessive('James')).toBe('James’');
    expect(possessive('  Rick ')).toBe('Rick’s');
    expect(possessive('')).toBe('');
  });
});

describe('storiesTitle', () => {
  it('names the shelf after the writer, in title case', () => {
    expect(storiesTitle('Natahlia')).toBe('Natahlia’s Stories');
    expect(storiesTitle('natahlia')).toBe('Natahlia’s Stories');
    expect(storiesTitle('James')).toBe('James’ Stories');
    expect(storiesTitle('McKay')).toBe('McKay’s Stories');
    expect(storiesTitle('rick tammon')).toBe('Rick Tammon’s Stories');
  });

  it('stays "My Stories" until there is a name, or while the account has not loaded', () => {
    expect(storiesTitle(null)).toBe('My Stories');
    expect(storiesTitle(undefined)).toBe('My Stories');
    expect(storiesTitle('')).toBe('My Stories');
    expect(storiesTitle('Local writer')).toBe('My Stories');
    expect(storiesTitle(null, 'The Shelf')).toBe('The Shelf');
  });

  it('shows a hostile name as text, cased, never interpreted', () => {
    expect(storiesTitle('<b>x</b>')).toBe('<B>x</b>’s Stories');
  });
});
