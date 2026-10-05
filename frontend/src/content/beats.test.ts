import { describe, expect, it } from 'vitest';
import { acts, BEAT_KEYS, beats, beatsOfAct, findBeat } from './beats';

describe('the beat sheet content', () => {
  it('has fifteen beats, each with a unique key, in reading order through three acts', () => {
    expect(beats).toHaveLength(15);
    expect(new Set(BEAT_KEYS).size).toBe(15);
    expect(beats.map((b) => b.act)).toEqual([1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3]);
    expect(beatsOfAct(1)).toHaveLength(6);
    expect(beatsOfAct(2)).toHaveLength(6);
    expect(beatsOfAct(3)).toHaveLength(3);
    expect(beats[0]!.key).toBe('opening_image');
    expect(beats[14]!.key).toBe('final_image');
  });

  it('places every beat inside the book, from first page to last, never going backwards', () => {
    let last = 0;
    for (const beat of beats) {
      expect(beat.place.from, beat.key).toBeGreaterThanOrEqual(0);
      expect(beat.place.to, beat.key).toBeLessThanOrEqual(100);
      expect(beat.place.from, beat.key).toBeLessThan(beat.place.to);
      expect(beat.place.from, `${beat.key} starts before the beat before it`).toBeGreaterThanOrEqual(last);
      last = beat.place.from;
    }
    expect(beats[0]!.place.from).toBe(0);
    expect(beats[14]!.place.to).toBe(100);
    expect(findBeat('midpoint')!.place).toEqual({ from: 45, to: 55 });
  });

  it('gives every beat a name, an explanation, an example and a question, in full sentences', () => {
    for (const beat of beats) {
      expect(beat.name, beat.key).toMatch(/^[A-Z]/);
      expect(beat.explanation.length, beat.key).toBeGreaterThan(80);
      expect(beat.explanation, beat.key).toMatch(/\.$/);
      expect(beat.example.length, beat.key).toBeGreaterThan(80);
      expect(beat.example, beat.key).toMatch(/\.$/);
      expect(beat.question, beat.key).toMatch(/\?$/);
    }
    for (const act of [1, 2, 3] as const) {
      expect(acts[act].name).toMatch(/^Act/);
      expect(acts[act].intro).toMatch(/\.$/);
    }
  });

  it('draws its examples from books old enough to belong to everyone', () => {
    const named = beats.map((b) => b.example).join(' ');
    for (const book of [
      'A Christmas Carol',
      'Pride and Prejudice',
      'The Wonderful Wizard of Oz',
      'Treasure Island',
      'Jane Eyre',
    ]) {
      expect(named).toContain(book.split(' ').at(-1)!);
    }
  });

  it('finds a beat by key, and nothing for a key off the list', () => {
    expect(findBeat('catalyst')?.name).toBe('Catalyst');
    expect(findBeat('inciting_incident')).toBeUndefined();
    expect(findBeat('')).toBeUndefined();
  });
});
