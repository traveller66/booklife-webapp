import { describe, expect, it } from 'vitest';
import { SMALL_WORDS, titleCase } from './text';

describe('titleCase', () => {
  it('capitalises every word but the small ones', () => {
    expect(titleCase('the shelf')).toBe('The Shelf');
    expect(titleCase('start a new story')).toBe('Start a New Story');
    expect(titleCase('the workshop is out of reach')).toBe('The Workshop Is Out of Reach');
    expect(titleCase('delete this story for good?')).toBe('Delete This Story for Good?');
    expect(titleCase('dark night of the soul')).toBe('Dark Night of the Soul');
    expect(titleCase('fun and games')).toBe('Fun and Games');
    expect(titleCase('break into two')).toBe('Break into Two');
    expect(titleCase('grow a story from a seed.')).toBe('Grow a Story from a Seed.');
  });

  it('capitalises a small word that begins or ends the title', () => {
    expect(titleCase('a writer’s workshop')).toBe('A Writer’s Workshop');
    expect(titleCase('bad guys close in')).toBe('Bad Guys Close In');
    expect(titleCase('from seed to book')).toBe('From Seed to Book');
    expect(titleCase('the')).toBe('The');
  });

  it('starts again after a separator', () => {
    expect(titleCase('act one · the world as it is')).toBe('Act One · The World as It Is');
    expect(titleCase('chapter 1 · scene 2 · the lane')).toBe('Chapter 1 · Scene 2 · The Lane');
    expect(titleCase('beats: a guide')).toBe('Beats: A Guide');
    expect(titleCase('mist — the long night')).toBe('Mist — The Long Night');
  });

  it('leaves words that were spelt with capitals on purpose, and words with no letters', () => {
    expect(titleCase('why BookLife?')).toBe('Why BookLife?');
    expect(titleCase('no AI at runtime')).toBe('No AI at Runtime');
    expect(titleCase('scene 2')).toBe('Scene 2');
    expect(titleCase('1 of 15')).toBe('1 of 15');
    expect(titleCase('')).toBe('');
    expect(titleCase('   ')).toBe('   ');
  });

  it('keeps whitespace, punctuation and quotes where they were', () => {
    expect(titleCase('  the  lane ')).toBe('  The  Lane ');
    expect(titleCase('“the lane”')).toBe('“The Lane”');
    expect(titleCase('idea & concept brainstormer')).toBe('Idea & Concept Brainstormer');
    expect(titleCase('picture-book pages')).toBe('Picture-Book Pages');
    expect(titleCase('tone & mood analyzer')).toBe('Tone & Mood Analyzer');
  });

  it('is already satisfied by its own output', () => {
    for (const text of [
      'The Shelf',
      'Dark Night of the Soul',
      'Act One · The World as It Is',
      'Why BookLife?',
    ]) {
      expect(titleCase(text)).toBe(text);
    }
  });

  it('counts the articles, conjunctions and short prepositions as small', () => {
    for (const word of ['a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'from', 'with']) {
      expect(SMALL_WORDS.has(word), word).toBe(true);
    }
    for (const word of ['is', 'it', 'this', 'your', 'not']) {
      expect(SMALL_WORDS.has(word), word).toBe(false);
    }
  });
});
