/**
 * The noise of the party (step 35): a popper's pop, then Happy Birthday,
 * made by the Web Audio API from a burst of noise and a few oscillators. No
 * audio file, nothing fetched, nothing the site's policy refuses. The
 * melody is public domain (brain/references/happy-birthday.md). The notes
 * and their timing are data, so they are tested without a browser; the
 * playing is tested with a stand-in context.
 */

/** A note as semitones from A4 (440 Hz), or null for a rest, and its length in beats. */
export interface Note {
  semitones: number | null;
  beats: number;
}

/** Beats a minute. */
export const TEMPO = 150;
/** The pop comes first; the tune starts this many seconds after it. */
export const TUNE_AFTER = 0.45;
/** How long the pop lasts, in seconds. */
export const POP_LENGTH = 0.12;

const G4 = -2;
const A4 = 0;
const B4 = 2;
const C5 = 3;
const D5 = 5;
const E5 = 7;
const F5 = 8;
const G5 = 10;

/** Happy Birthday in C, all four lines; "hap-py" is a dotted quaver and a semiquaver, the rest crotchets. */
export const HAPPY_BIRTHDAY: Note[] = [
  // Happy birthday to you
  { semitones: G4, beats: 0.75 },
  { semitones: G4, beats: 0.25 },
  { semitones: A4, beats: 1 },
  { semitones: G4, beats: 1 },
  { semitones: C5, beats: 1 },
  { semitones: B4, beats: 2 },
  // Happy birthday to you
  { semitones: G4, beats: 0.75 },
  { semitones: G4, beats: 0.25 },
  { semitones: A4, beats: 1 },
  { semitones: G4, beats: 1 },
  { semitones: D5, beats: 1 },
  { semitones: C5, beats: 2 },
  // Happy birthday, dear Natahlia
  { semitones: G4, beats: 0.75 },
  { semitones: G4, beats: 0.25 },
  { semitones: G5, beats: 1 },
  { semitones: E5, beats: 1 },
  { semitones: C5, beats: 1 },
  { semitones: B4, beats: 1 },
  { semitones: A4, beats: 1 },
  // Happy birthday to you
  { semitones: F5, beats: 0.75 },
  { semitones: F5, beats: 0.25 },
  { semitones: E5, beats: 1 },
  { semitones: C5, beats: 1 },
  { semitones: D5, beats: 1 },
  { semitones: C5, beats: 2 },
];

/** 440 Hz at A4, a semitone a twelfth of an octave. */
export function frequency(semitones: number): number {
  return 440 * Math.pow(2, semitones / 12);
}

/** Seconds a note lasts at the tempo. */
export function seconds(beats: number, tempo = TEMPO): number {
  return (beats * 60) / tempo;
}

/** How long the whole thing takes, pop to last note, in seconds. */
export function duration(tune: readonly Note[] = HAPPY_BIRTHDAY, tempo = TEMPO): number {
  return TUNE_AFTER + tune.reduce((sum, note) => sum + seconds(note.beats, tempo), 0);
}

/**
 * Plays the pop and the tune from now on the context's clock, everything
 * scheduled at once. Returns a stop that silences whatever is left.
 */
export function playFanfare(
  context: AudioContext,
  tune: readonly Note[] = HAPPY_BIRTHDAY,
  tempo = TEMPO,
  random: () => number = Math.random,
): () => void {
  const master = context.createGain();
  master.gain.value = 0.5;
  master.connect(context.destination);
  const at = context.currentTime;
  pop(context, master, at, random);
  let time = at + TUNE_AFTER;
  const stops: Array<() => void> = [];
  for (const note of tune) {
    const length = seconds(note.beats, tempo);
    if (note.semitones !== null) stops.push(ring(context, master, frequency(note.semitones), time, length));
    time += length;
  }
  return () => {
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.value = 0;
    for (const stop of stops) stop();
    master.disconnect();
  };
}

/** A party popper: a tenth of a second of noise, loud then gone, through a low-pass filter so it thuds rather than hisses. */
function pop(context: AudioContext, out: AudioNode, at: number, random: () => number): void {
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * POP_LENGTH), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = (random() * 2 - 1) * (1 - i / data.length);
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1800;
  const gain = context.createGain();
  gain.gain.setValueAtTime(1, at);
  gain.gain.exponentialRampToValueAtTime(0.01, at + POP_LENGTH);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  source.start(at);
  source.stop(at + POP_LENGTH);
}

/** One note: a triangle wave with a quick attack and a soft release, so the notes do not click. */
function ring(context: AudioContext, out: AudioNode, hertz: number, at: number, length: number): () => void {
  const oscillator = context.createOscillator();
  oscillator.type = 'triangle';
  oscillator.frequency.value = hertz;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.6, at + 0.02);
  gain.gain.setValueAtTime(0.6, at + Math.max(0.02, length - 0.08));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  oscillator.connect(gain);
  gain.connect(out);
  oscillator.start(at);
  oscillator.stop(at + length);
  return () => oscillator.stop();
}
