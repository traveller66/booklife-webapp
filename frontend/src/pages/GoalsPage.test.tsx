import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { goals as copy, stories } from '../content/site';
import { fakeApi, makeGoals, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

/** One of the three tiles, by its heading. */
const tile = (name: string) =>
  within(screen.getByRole('heading', { level: 2, name }).parentElement as HTMLElement);
const form = () => within(screen.getByRole('form', { name: copy.targets.heading }));
const patches = (api: FakeApi) => api.calls.filter((c) => c.method === 'PATCH' && c.url === '/api/goals');

describe('GoalsPage', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
    vi.restoreAllMocks();
  });

  it('shows today, the week and the streak, with no targets yet, and a way back to the workshop', async () => {
    api = fakeApi();
    renderAt('/goals');
    expect(screen.getByRole('heading', { level: 1, name: copy.heading })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(copy.loading);
    await screen.findByRole('heading', { level: 2, name: copy.today.heading });
    expect(tile(copy.today.heading).getByText('0')).toBeInTheDocument();
    expect(tile(copy.today.heading).getByText(copy.today.noTarget)).toBeInTheDocument();
    expect(tile(copy.week.heading).getByText(`words ${copy.week.since}`)).toBeInTheDocument();
    expect(tile(copy.week.heading).getByText(copy.week.noTarget)).toBeInTheDocument();
    expect(tile(copy.streak.heading).getByText(`days ${copy.streak.unitAny}`)).toBeInTheDocument();
    expect(tile(copy.streak.heading).getByText(copy.streak.none)).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByText(copy.chart.nothing)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: copy.back })).toHaveAttribute('href', '/#tools');
    expect(api.calls).toContainEqual({ method: 'GET', url: '/api/goals' });
  });

  it('measures today and the week against their targets, and says how far is left', async () => {
    api = fakeApi({
      goals: makeGoals({ dailyTarget: 500, weeklyTarget: 3000, streak: 2 }, { 0: 320, 1: 600, 2: 450 }),
    });
    renderAt('/goals');
    await screen.findByRole('heading', { level: 2, name: copy.today.heading });
    const today = tile(copy.today.heading);
    expect(today.getByText('320')).toBeInTheDocument();
    expect(today.getByText('of 500 words')).toBeInTheDocument();
    expect(today.getByText(`180 ${copy.today.toGo}`)).toBeInTheDocument();
    const meter = today.getByRole('progressbar', { name: copy.today.heading });
    expect(meter).toHaveAttribute('aria-valuenow', '320');
    expect(meter).toHaveAttribute('aria-valuemax', '500');
    expect(meter).toHaveAttribute('aria-valuetext', '320 of 500 words');
    const week = tile(copy.week.heading);
    expect(week.getByText('1,370')).toBeInTheDocument();
    expect(week.getByText(`of 3,000 words ${copy.week.since}`)).toBeInTheDocument();
    expect(week.getByText(`1,630 ${copy.week.toGo}`)).toBeInTheDocument();
    const streak = tile(copy.streak.heading);
    expect(streak.getByText('2')).toBeInTheDocument();
    expect(streak.getByText(`days ${copy.streak.unitTarget}`)).toBeInTheDocument();
    expect(streak.getByText(copy.streak.keepGoing)).toBeInTheDocument();
  });

  it('says when today and the week are done, and that today already counts toward the streak', async () => {
    api = fakeApi({
      goals: makeGoals({ dailyTarget: 300, weeklyTarget: 1000, streak: 1 }, { 0: 1200 }),
    });
    renderAt('/goals');
    await screen.findByText(copy.today.met);
    expect(screen.getByText(copy.week.met)).toBeInTheDocument();
    expect(tile(copy.streak.heading).getByText(`day ${copy.streak.unitTarget}`)).toBeInTheDocument();
    expect(tile(copy.streak.heading).getByText(copy.streak.counting)).toBeInTheDocument();
    // The meter stops at full, however far past the target the day went.
    expect(tile(copy.today.heading).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '300');
  });

  it('says one word as a word', async () => {
    api = fakeApi({ goals: makeGoals({}, { 0: 1 }) });
    renderAt('/goals');
    await screen.findByRole('heading', { level: 2, name: copy.today.heading });
    expect(tile(copy.today.heading).getByText('word')).toBeInTheDocument();
    expect(tile(copy.week.heading).getByText(`word ${copy.week.since}`)).toBeInTheDocument();
  });

  it('sets a target from the form, sends only what changed, and every tile follows', async () => {
    api = fakeApi({ goals: makeGoals({}, { 0: 320 }) });
    renderAt('/goals');
    const daily = await screen.findByLabelText(copy.targets.dailyLabel);
    expect(daily).toHaveValue('');
    fireEvent.change(daily, { target: { value: '1,000' } });
    fireEvent.click(form().getByRole('button', { name: copy.targets.save }));
    await waitFor(() => expect(form().getByRole('status')).toHaveTextContent(copy.targets.saved));
    expect(patches(api)).toEqual([{ method: 'PATCH', url: '/api/goals', body: { dailyTarget: 1000 } }]);
    expect(daily).toHaveValue('1000');
    expect(tile(copy.today.heading).getByText('of 1,000 words')).toBeInTheDocument();
    expect(tile(copy.streak.heading).getByText(`days ${copy.streak.unitTarget}`)).toBeInTheDocument();

    // Emptying a field takes that target away.
    fireEvent.change(daily, { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(copy.targets.weeklyLabel), { target: { value: '5000' } });
    expect(form().getByRole('status')).toBeEmptyDOMElement();
    fireEvent.click(form().getByRole('button', { name: copy.targets.save }));
    await waitFor(() => expect(patches(api)).toHaveLength(2));
    expect(patches(api)[1]!.body).toEqual({ dailyTarget: null, weeklyTarget: 5000 });
    expect(await tile(copy.week.heading).findByText(`of 5,000 words ${copy.week.since}`)).toBeInTheDocument();
    expect(tile(copy.today.heading).getByText(copy.today.noTarget)).toBeInTheDocument();
  });

  it('says when nothing has changed, without calling the server', async () => {
    api = fakeApi({ goals: makeGoals({ dailyTarget: 500 }) });
    renderAt('/goals');
    const daily = await screen.findByLabelText(copy.targets.dailyLabel);
    fireEvent.change(daily, { target: { value: ' 500 ' } });
    fireEvent.click(form().getByRole('button', { name: copy.targets.save }));
    expect(await form().findByText(copy.targets.nothingToSave)).toBeInTheDocument();
    expect(patches(api)).toHaveLength(0);
  });

  it('refuses a target that is not a whole number of words, naming the field, and sends nothing', async () => {
    api = fakeApi();
    renderAt('/goals');
    const daily = await screen.findByLabelText(copy.targets.dailyLabel);
    const weekly = screen.getByLabelText(copy.targets.weeklyLabel);
    fireEvent.change(daily, { target: { value: 'lots' } });
    fireEvent.change(weekly, { target: { value: '0' } });
    fireEvent.click(form().getByRole('button', { name: copy.targets.save }));
    expect(await screen.findByText('A target is a whole number of words.')).toBeInTheDocument();
    expect(daily).toHaveAttribute('aria-invalid', 'true');
    expect(daily).toHaveAccessibleDescription(
      `${copy.targets.dailyHint} A target is a whole number of words.`,
    );
    expect(weekly).toHaveAccessibleDescription(`${copy.targets.weeklyHint} A target is at least one word.`);
    expect(patches(api)).toHaveLength(0);
    // Put right, the marks go.
    fireEvent.change(daily, { target: { value: '500' } });
    fireEvent.change(weekly, { target: { value: '' } });
    fireEvent.click(form().getByRole('button', { name: copy.targets.save }));
    await waitFor(() => expect(form().getByRole('status')).toHaveTextContent(copy.targets.saved));
    expect(daily).not.toHaveAttribute('aria-invalid');
  });

  it('shows the server’s refusal', async () => {
    api = fakeApi();
    renderAt('/goals');
    const daily = await screen.findByLabelText(copy.targets.dailyLabel);
    api.fail({
      status: 400,
      body: { error: 'Refused.', issues: [{ path: 'dailyTarget', message: 'Not that one.' }] },
    });
    fireEvent.change(daily, { target: { value: '500' } });
    fireEvent.click(form().getByRole('button', { name: copy.targets.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not that one.');
    expect(form().getByRole('button', { name: copy.targets.save })).toBeEnabled();
  });

  it('says where the day begins and ends, and how the words are counted', async () => {
    api = fakeApi();
    api.account.timeZone = 'America/New_York';
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(
      () => ({ resolvedOptions: () => ({ timeZone: 'America/New_York' }) }) as unknown as Intl.DateTimeFormat,
    );
    renderAt('/goals');
    const how = within(await screen.findByRole('region', { name: copy.howItCounts.heading }));
    expect(how.getByText('America/New York')).toBeInTheDocument();
    expect(how.getByText(copy.howItCounts.added)).toBeInTheDocument();
  });

  it('reads the goals again once the site has told the server this browser’s zone', async () => {
    api = fakeApi();
    api.account.timeZone = 'UTC';
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(
      () => ({ resolvedOptions: () => ({ timeZone: 'Europe/London' }) }) as unknown as Intl.DateTimeFormat,
    );
    renderAt('/goals');
    const how = within(await screen.findByRole('region', { name: copy.howItCounts.heading }));
    expect(await how.findByText('Europe/London')).toBeInTheDocument();
    expect(api.calls).toContainEqual({
      method: 'PATCH',
      url: '/api/account',
      body: { timeZone: 'Europe/London' },
    });
    const reads = api.calls.filter((c) => c.method === 'GET' && c.url === '/api/goals');
    expect(reads.length).toBeGreaterThanOrEqual(1);
    expect(reads.length).toBeLessThanOrEqual(2);
  });

  it('shows the out-of-reach notice, and the message on other failures', async () => {
    api = fakeApi();
    api.fail('unreachable');
    renderAt('/goals');
    expect(
      await screen.findByRole('heading', { level: 2, name: stories.unreachable.heading }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    api.fail({ status: 500, body: { error: 'Could not read the goals.' } });
    fireEvent.click(screen.getByRole('button', { name: stories.unreachable.retry }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the goals.');
  });

  it('has no axe violations, with targets, words and the table open', async () => {
    api = fakeApi({
      goals: makeGoals({ dailyTarget: 500, weeklyTarget: 3000, streak: 2 }, { 0: 320, 1: 600, 9: 2100 }),
    });
    const { container } = renderAt('/goals');
    await screen.findByRole('heading', { level: 2, name: copy.chart.heading });
    fireEvent.click(screen.getByText(copy.chart.tableToggle));
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
