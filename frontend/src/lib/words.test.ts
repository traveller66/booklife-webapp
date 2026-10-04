import { describe, expect, it } from 'vitest';
import {
  countWords,
  describeChapters,
  describePages,
  describeWords,
  pagesOf,
  percentOfTarget,
  WORDS_PER_PAGE,
} from './words';

describe('countWords', () => {
  it('counts runs of non-whitespace, as the database does', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('   \n\t ')).toBe(0);
    expect(countWords('one')).toBe(1);
    expect(countWords('  The mist came up the lane,\n\nand Wren waited.  ')).toBe(9);
    expect(countWords('well-known words—dashes count as glue')).toBe(5);
    expect(countWords('ünïcödé 🦋 words')).toBe(3);
  });
});

describe('pagesOf', () => {
  it('fills a manuscript page every 250 words, rounding up, and none for no words', () => {
    expect(WORDS_PER_PAGE).toBe(250);
    expect(pagesOf(0)).toBe(0);
    expect(pagesOf(-5)).toBe(0);
    expect(pagesOf(1)).toBe(1);
    expect(pagesOf(250)).toBe(1);
    expect(pagesOf(251)).toBe(2);
    expect(pagesOf(80_000)).toBe(320);
  });
});

describe('the descriptions', () => {
  it('say words with a thousands separator and the right plural', () => {
    expect(describeWords(0)).toBe('no words yet');
    expect(describeWords(1)).toBe('1 word');
    expect(describeWords(2)).toBe('2 words');
    expect(describeWords(1240)).toBe('1,240 words');
  });

  it('say pages, or nothing for no words', () => {
    expect(describePages(0)).toBe('');
    expect(describePages(100)).toBe('1 page');
    expect(describePages(600)).toBe('about 3 pages');
    expect(describePages(300_000)).toBe('about 1,200 pages');
  });

  it('say chapters with the right plural', () => {
    expect(describeChapters(0)).toBe('no chapters yet');
    expect(describeChapters(1)).toBe('1 chapter');
    expect(describeChapters(12)).toBe('12 chapters');
  });
});

describe('percentOfTarget', () => {
  it('is null without a target, whole and capped at 100 otherwise', () => {
    expect(percentOfTarget(500, null)).toBeNull();
    expect(percentOfTarget(500, 0)).toBeNull();
    expect(percentOfTarget(0, 80_000)).toBe(0);
    expect(percentOfTarget(20_000, 80_000)).toBe(25);
    expect(percentOfTarget(1, 3)).toBe(33);
    expect(percentOfTarget(90_000, 80_000)).toBe(100);
    expect(percentOfTarget(-10, 80_000)).toBe(0);
  });
});
