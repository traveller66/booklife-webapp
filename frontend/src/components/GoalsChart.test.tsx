import { act, fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { goals as copy } from '../content/site';
import { makeGoals } from '../test/fake-api';
import { GoalsChart } from './GoalsChart';

/** Thirty days ending Wednesday 7 October 2026, with words on a few of them. */
const days = makeGoals({}, { 0: 320, 1: 600, 2: 450, 9: 2100, 29: 40 }).days;

const chart = () => screen.getByRole('img');
const bars = (container: HTMLElement) => container.querySelectorAll('svg[role="img"] path');

describe('GoalsChart', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('draws a bar for each day with words, and says what it shows in words', () => {
    const { container } = render(<GoalsChart days={days} dailyTarget={null} />);
    expect(bars(container)).toHaveLength(5);
    expect(chart()).toHaveAccessibleName(
      'Words added each day, today on the right. In thirty days: 3,510 words. Best day: Monday 28 September, 2,100 words.',
    );
    // The axis in clean steps, and five dates: today and every seventh day back.
    const svg = within(chart() as unknown as HTMLElement);
    for (const tick of ['0', '1,000', '2,000', '3,000']) expect(svg.getByText(tick)).toBeInTheDocument();
    for (const date of ['9 Sep', '16 Sep', '23 Sep', '30 Sep', copy.today.heading])
      expect(svg.getByText(date)).toBeInTheDocument();
    expect(screen.queryByText(copy.chart.nothing)).not.toBeInTheDocument();
  });

  it('draws taller bars for more words, each from the same baseline', () => {
    const { container } = render(<GoalsChart days={days} dailyTarget={null} />);
    const heights = [...bars(container)].map((path) => {
      const d = path.getAttribute('d')!;
      const foot = Number(/^M[\d.]+,([\d.]+)/.exec(d)![1]);
      const top = Number(/A[\d.]+,[\d.]+ 0 0 1 [\d.]+,([\d.]+)/.exec(d)![1]);
      return { foot, height: foot - top };
    });
    expect(new Set(heights.map((h) => h.foot)).size).toBe(1);
    const byWords = [40, 2100, 450, 600, 320]; // oldest first, as drawn
    const ratio = heights[1]!.height / 2100;
    heights.forEach((h, i) => expect(h.height).toBeCloseTo(byWords[i]! * ratio, 5));
  });

  it('draws the daily target as a line with its number, and makes room for it above the bars', () => {
    render(<GoalsChart days={makeGoals({}, { 0: 100 }).days} dailyTarget={500} />);
    const svg = within(chart() as unknown as HTMLElement);
    expect(svg.getByText(`${copy.chart.target}: 500`)).toBeInTheDocument();
    expect(svg.getByText('600')).toBeInTheDocument(); // the axis reaches past the target, not just the bars
  });

  it('shows a day’s words on hover, and hides them when the pointer leaves', () => {
    const { container } = render(<GoalsChart days={days} dailyTarget={null} />);
    const slot = container.querySelector('g[data-day="2026-09-28"] rect')!;
    fireEvent.pointerEnter(slot);
    // The tooltip's own text (the table below has the same day in a row of its own).
    expect(screen.getByText('Monday 28 September', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('2,100 words', { selector: 'span' })).toBeInTheDocument();
    expect(container.querySelector('g[data-day="2026-09-28"] path')!.getAttribute('class')).toMatch(
      /barHovered/,
    );
    // An empty day has no bar, but its slot still answers.
    fireEvent.pointerEnter(container.querySelector('g[data-day="2026-10-04"] rect')!);
    expect(screen.getByText('Sunday 4 October', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('0 words', { selector: 'span' })).toBeInTheDocument();
    fireEvent.pointerLeave(container.querySelector('svg[role="img"]')!.parentElement!);
    expect(screen.queryByText('Sunday 4 October', { selector: 'strong' })).not.toBeInTheDocument();
  });

  it('gives the totals, and every day in a table, newest first, with whether the target was met', () => {
    render(<GoalsChart days={days} dailyTarget={500} />);
    expect(screen.getByText(copy.chart.total).nextSibling).toHaveTextContent('3,510 words');
    expect(screen.getByText(copy.chart.best).nextSibling).toHaveTextContent('28 Sep, 2,100 words');
    expect(screen.getByText(copy.chart.written).nextSibling).toHaveTextContent('5 of 30');
    const table = screen.getByRole('table', { hidden: true });
    const rows = within(table).getAllByRole('row', { hidden: true });
    expect(rows).toHaveLength(31);
    expect(rows[1]).toHaveTextContent('Wednesday 7 October320No');
    expect(rows[2]).toHaveTextContent('Tuesday 6 October600Yes');
    expect(rows[30]).toHaveTextContent('Tuesday 8 September40No');
  });

  it('leaves the target column out when there is no target', () => {
    render(<GoalsChart days={days} dailyTarget={null} />);
    const table = screen.getByRole('table', { hidden: true });
    expect(within(table).queryByText(copy.chart.tableMet)).not.toBeInTheDocument();
  });

  it('says when nothing has been written, with the baseline alone and no best day', () => {
    const { container } = render(<GoalsChart days={makeGoals().days} dailyTarget={null} />);
    expect(screen.getByText(copy.chart.nothing)).toBeInTheDocument();
    expect(bars(container)).toHaveLength(0);
    expect(within(chart() as unknown as HTMLElement).getAllByText(/^[\d,]+$/)).toHaveLength(1); // the 0 alone
    expect(screen.getByText(copy.chart.best).nextSibling).toHaveTextContent('–');
    expect(chart()).toHaveAccessibleName(
      'Words added each day, today on the right. In thirty days: 0 words.',
    );
  });

  it('draws itself at the width of its box, and follows the box when it changes', () => {
    let width = 360;
    let changed: () => void = () => {};
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => width);
    const stop = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          changed = callback;
        }
        observe() {}
        disconnect = stop;
      },
    );
    const { unmount } = render(<GoalsChart days={days} dailyTarget={null} />);
    expect(chart()).toHaveAttribute('width', '360');
    width = 900;
    act(() => changed());
    expect(chart()).toHaveAttribute('width', '900');
    width = 0; // hidden: keep the last width rather than draw nothing
    act(() => changed());
    expect(chart()).toHaveAttribute('width', '900');
    unmount();
    expect(stop).toHaveBeenCalled();
  });

  it('has no axe violations', async () => {
    const { container } = render(<GoalsChart days={days} dailyTarget={500} />);
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
