import { useLayoutEffect, useRef, useState } from 'react';
import { goals as copy } from '../content/site';
import {
  column,
  formatNumber,
  longDay,
  niceScale,
  recentTotals,
  shortDay,
  wordsCount,
  type WordsOnDay,
} from '../lib/goals';
import styles from './GoalsChart.module.css';

/** The chart's frame, in pixels: room for the word counts on the left and the dates below. */
const HEIGHT = 220;
const MARGIN = { top: 16, right: 8, bottom: 28, left: 52 };
/** Bars never grow fatter than this, however wide the screen; the rest of the slot is air. */
const BAR_MAX = 24;
/** The white gap between neighbouring bars. */
const GAP = 2;
/** Until the box has been measured (and in tests, where nothing is): a desktop width. */
const FALLBACK_WIDTH = 640;

/**
 * The last thirty days as columns, in plain SVG: one bar per day from a
 * shared baseline, the daily target as a line across them, a few dates
 * underneath, and the day's words on hover. The same numbers are in a table
 * below it for anyone who cannot see the bars.
 */
export function GoalsChart({ days, dailyTarget }: { days: WordsOnDay[]; dailyTarget: number | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(FALLBACK_WIDTH);
  const [hovered, setHovered] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      if (element.clientWidth > 0) setWidth(element.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { total, best, written } = recentTotals(days);
  const most = Math.max(0, ...days.map((d) => d.words), dailyTarget ?? 0);
  const scale = niceScale(most);
  const plotWidth = Math.max(1, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const band = plotWidth / Math.max(1, days.length);
  const barWidth = Math.max(2, Math.min(BAR_MAX, band - GAP));
  const y = (words: number) => MARGIN.top + plotHeight - (words / scale.top) * plotHeight;
  const baseline = MARGIN.top + plotHeight;
  const last = days.length - 1;
  const summary = `${copy.chart.intro} ${copy.chart.total}: ${wordsCount(total)}.${
    best ? ` ${copy.chart.best}: ${longDay(best.day)}, ${wordsCount(best.words)}.` : ''
  }`;
  const hoveredDay = hovered === null ? null : days[hovered];

  return (
    <div className={styles.chart}>
      {total === 0 ? <p className={styles.nothing}>{copy.chart.nothing}</p> : null}
      <div ref={box} className={styles.box} onPointerLeave={() => setHovered(null)}>
        <svg
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={summary}
          className={styles.svg}
        >
          {scale.ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={y(tick)}
                y2={y(tick)}
                className={tick === 0 ? styles.baseline : styles.grid}
              />
              <text x={MARGIN.left - 8} y={y(tick)} className={styles.tick} dy="0.32em" textAnchor="end">
                {formatNumber(tick)}
              </text>
            </g>
          ))}

          {days.map((d, i) => {
            const x = MARGIN.left + i * band + (band - barWidth) / 2;
            const top = y(d.words);
            return (
              <g key={d.day} data-day={d.day}>
                {d.words > 0 ? (
                  <path
                    d={column(x, top, barWidth, baseline)}
                    className={i === hovered ? `${styles.bar} ${styles.barHovered}` : styles.bar}
                  />
                ) : null}
                {/* The hover target: the whole slot, top to bottom, wider than the bar. */}
                <rect
                  x={MARGIN.left + i * band}
                  y={MARGIN.top}
                  width={band}
                  height={plotHeight}
                  className={styles.hit}
                  onPointerEnter={() => setHovered(i)}
                />
                {(last - i) % 7 === 0 ? (
                  <text
                    x={MARGIN.left + i * band + band / 2}
                    y={HEIGHT - 8}
                    className={styles.date}
                    textAnchor="middle"
                  >
                    {i === last ? copy.today.heading : shortDay(d.day)}
                  </text>
                ) : null}
              </g>
            );
          })}

          {dailyTarget !== null ? (
            <g className={styles.target}>
              <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(dailyTarget)} y2={y(dailyTarget)} />
              <text x={MARGIN.left + 6} y={y(dailyTarget) - 6}>
                {`${copy.chart.target}: ${formatNumber(dailyTarget)}`}
              </text>
            </g>
          ) : null}
        </svg>

        {hoveredDay ? (
          <p
            className={styles.tooltip}
            style={{
              left: `${Math.min(Math.max(MARGIN.left + (hovered! + 0.5) * band, 80), width - 80)}px`,
              top: `${Math.max(0, y(hoveredDay.words) - 8)}px`,
            }}
            aria-hidden="true"
          >
            <strong>{longDay(hoveredDay.day)}</strong>
            <span>{wordsCount(hoveredDay.words)}</span>
          </p>
        ) : null}
      </div>

      <dl className={styles.totals}>
        <div>
          <dt>{copy.chart.total}</dt>
          <dd>{wordsCount(total)}</dd>
        </div>
        <div>
          <dt>{copy.chart.best}</dt>
          <dd>{best ? `${shortDay(best.day)}, ${wordsCount(best.words)}` : '–'}</dd>
        </div>
        <div>
          <dt>{copy.chart.written}</dt>
          <dd>{`${written} of ${days.length}`}</dd>
        </div>
      </dl>

      <details className={styles.table}>
        <summary>{copy.chart.tableToggle}</summary>
        <table>
          <caption className="visually-hidden">{copy.chart.heading}</caption>
          <thead>
            <tr>
              <th scope="col">{copy.chart.tableDay}</th>
              <th scope="col">{copy.chart.tableWords}</th>
              {dailyTarget !== null ? <th scope="col">{copy.chart.tableMet}</th> : null}
            </tr>
          </thead>
          <tbody>
            {[...days].reverse().map((d) => (
              <tr key={d.day}>
                <th scope="row">{longDay(d.day)}</th>
                <td>{formatNumber(d.words)}</td>
                {dailyTarget !== null ? (
                  <td>{d.words >= dailyTarget ? copy.chart.yes : copy.chart.no}</td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
