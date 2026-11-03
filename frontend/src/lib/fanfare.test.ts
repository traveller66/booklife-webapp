import { describe, expect, it, vi } from 'vitest';
import {
  duration,
  frequency,
  HAPPY_BIRTHDAY,
  playFanfare,
  POP_LENGTH,
  seconds,
  TEMPO,
  TUNE_AFTER,
  type Note,
} from './fanfare';

interface FakeParam {
  value: number;
  setValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  cancelScheduledValues: ReturnType<typeof vi.fn>;
}

const param = (): FakeParam => ({
  value: 1,
  setValueAtTime: vi.fn(),
  exponentialRampToValueAtTime: vi.fn(),
  cancelScheduledValues: vi.fn(),
});

/** A stand-in AudioContext that records the graph the fanfare builds. */
function fakeContext(currentTime = 10) {
  const gains: Array<{
    gain: FakeParam;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];
  const oscillators: Array<{
    type: string;
    frequency: { value: number };
    connect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }> = [];
  const sources: Array<{
    buffer: { length: number; data: Float32Array } | null;
    connect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }> = [];
  const filters: Array<{ type: string; frequency: { value: number }; connect: ReturnType<typeof vi.fn> }> =
    [];
  const destination = { name: 'speakers' };
  const context = {
    currentTime,
    sampleRate: 48_000,
    destination,
    createGain: vi.fn(() => {
      const gain = { gain: param(), connect: vi.fn(), disconnect: vi.fn() };
      gains.push(gain);
      return gain;
    }),
    createOscillator: vi.fn(() => {
      const oscillator = {
        type: 'sine',
        frequency: { value: 0 },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscillators.push(oscillator);
      return oscillator;
    }),
    createBuffer: vi.fn((_channels: number, length: number) => {
      const data = new Float32Array(length);
      return { length, data, getChannelData: () => data };
    }),
    createBufferSource: vi.fn(() => {
      const source = { buffer: null, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
      sources.push(source);
      return source;
    }),
    createBiquadFilter: vi.fn(() => {
      const filter = { type: '', frequency: { value: 0 }, connect: vi.fn() };
      filters.push(filter);
      return filter;
    }),
  };
  return { context: context as unknown as AudioContext, destination, gains, oscillators, sources, filters };
}

describe('the notes', () => {
  it('tunes A4 to 440 Hz and an octave to twice that', () => {
    expect(frequency(0)).toBe(440);
    expect(frequency(12)).toBe(880);
    expect(frequency(-12)).toBe(220);
    expect(frequency(-2)).toBeCloseTo(392, 0); // G4
    expect(frequency(3)).toBeCloseTo(523.25, 1); // C5
  });

  it('turns beats into seconds at the tempo', () => {
    expect(seconds(1, 150)).toBeCloseTo(0.4);
    expect(seconds(0.75)).toBeCloseTo((0.75 * 60) / TEMPO);
    expect(seconds(2, 60)).toBe(2);
  });

  it('is Happy Birthday: four lines of six beats, starting on G and ending on C', () => {
    expect(HAPPY_BIRTHDAY).toHaveLength(25);
    const total = HAPPY_BIRTHDAY.reduce((sum, note) => sum + note.beats, 0);
    expect(total).toBe(24);
    expect(HAPPY_BIRTHDAY[0]).toEqual({ semitones: -2, beats: 0.75 });
    expect(HAPPY_BIRTHDAY[1]).toEqual({ semitones: -2, beats: 0.25 });
    expect(HAPPY_BIRTHDAY[HAPPY_BIRTHDAY.length - 1]).toEqual({ semitones: 3, beats: 2 });
    // "dear Na-tah-lia" climbs to the high G, the only one in the tune.
    expect(HAPPY_BIRTHDAY.filter((note) => note.semitones === 10)).toHaveLength(1);
    for (const note of HAPPY_BIRTHDAY) expect(note.semitones).not.toBeNull();
  });

  it('lasts ten seconds and a little, pop to last note', () => {
    expect(duration()).toBeCloseTo(TUNE_AFTER + 24 * 0.4);
    expect(duration([{ semitones: 0, beats: 1 }], 60)).toBeCloseTo(TUNE_AFTER + 1);
    expect(duration([])).toBe(TUNE_AFTER);
  });
});

describe('playFanfare', () => {
  it('pops at once: a short burst of fading noise through a low-pass filter', () => {
    const fake = fakeContext(10);
    playFanfare(fake.context, [], TEMPO, () => 1);
    expect(fake.sources).toHaveLength(1);
    const [source] = fake.sources;
    expect(source.buffer?.length).toBe(Math.ceil(48_000 * POP_LENGTH));
    const data = source.buffer!.data;
    expect(data[0]).toBeCloseTo(1); // loud
    expect(Math.abs(data[data.length - 1])).toBeLessThan(0.001); // then gone
    expect(source.start).toHaveBeenCalledWith(10);
    expect(source.stop).toHaveBeenCalledWith(10 + POP_LENGTH);
    expect(fake.filters).toHaveLength(1);
    expect(fake.filters[0].type).toBe('lowpass');
    expect(source.connect).toHaveBeenCalledWith(fake.filters[0]);
  });

  it('plays the tune after the pop, one oscillator a note, each starting where the last stopped', () => {
    const fake = fakeContext(10);
    playFanfare(fake.context);
    expect(fake.oscillators).toHaveLength(HAPPY_BIRTHDAY.length);
    let time = 10 + TUNE_AFTER;
    fake.oscillators.forEach((oscillator, i) => {
      const note = HAPPY_BIRTHDAY[i];
      expect(oscillator.type).toBe('triangle');
      expect(oscillator.frequency.value).toBeCloseTo(frequency(note.semitones!));
      expect(oscillator.start).toHaveBeenCalledWith(time);
      time += seconds(note.beats);
      expect(oscillator.stop.mock.calls[0][0]).toBeCloseTo(time);
    });
    expect(time).toBeCloseTo(10 + duration());
  });

  it('shapes every note so it does not click: a quick rise, a hold, a soft fall', () => {
    const fake = fakeContext(0);
    const short: Note[] = [{ semitones: 0, beats: 0.25 }]; // 0.1 s: shorter than the hold would allow
    playFanfare(fake.context, short);
    const [, , envelope] = fake.gains; // the master, the pop's, then the note's
    expect(envelope.gain.setValueAtTime).toHaveBeenNthCalledWith(1, 0.0001, TUNE_AFTER);
    expect(envelope.gain.exponentialRampToValueAtTime).toHaveBeenNthCalledWith(1, 0.6, TUNE_AFTER + 0.02);
    expect(envelope.gain.setValueAtTime).toHaveBeenNthCalledWith(2, 0.6, TUNE_AFTER + 0.02);
    expect(envelope.gain.exponentialRampToValueAtTime.mock.calls[1][0]).toBe(0.0001);
    expect(envelope.gain.exponentialRampToValueAtTime.mock.calls[1][1]).toBeCloseTo(TUNE_AFTER + 0.1);
  });

  it('skips a rest, keeping its time', () => {
    const fake = fakeContext(0);
    playFanfare(fake.context, [
      { semitones: null, beats: 1 },
      { semitones: 0, beats: 1 },
    ]);
    expect(fake.oscillators).toHaveLength(1);
    expect(fake.oscillators[0].start).toHaveBeenCalledWith(TUNE_AFTER + 0.4);
  });

  it('runs everything through one master gain into the speakers, at half volume', () => {
    const fake = fakeContext(0);
    playFanfare(fake.context, [{ semitones: 0, beats: 1 }]);
    const [master] = fake.gains;
    expect(master.gain.value).toBe(0.5);
    expect(master.connect).toHaveBeenCalledWith(fake.destination);
    for (const other of fake.gains.slice(1)) expect(other.connect).toHaveBeenCalledWith(master);
  });

  it('stops: silences the master, stops every note and lets go of the speakers', () => {
    const fake = fakeContext(5);
    const stop = playFanfare(fake.context, [
      { semitones: 0, beats: 1 },
      { semitones: 2, beats: 1 },
    ]);
    stop();
    const [master] = fake.gains;
    expect(master.gain.cancelScheduledValues).toHaveBeenCalledWith(5);
    expect(master.gain.value).toBe(0);
    expect(master.disconnect).toHaveBeenCalled();
    for (const oscillator of fake.oscillators) expect(oscillator.stop).toHaveBeenCalledTimes(2);
  });
});
