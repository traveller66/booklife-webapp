import type { Beat, BeatKey } from '../content/beats';
import { api } from './api';
import type { ScenePlace } from './manuscript';

/**
 * The beat sheet API, as functions, and the arithmetic that says whether a
 * beat's scene falls where the structure expects it. The fifteen beats
 * themselves, with their places in the book, are content
 * (content/beats.ts); the server holds only the writer's notes and the
 * scene each beat happens in.
 */

export interface StoryBeat {
  id: string;
  storyId: string;
  beat: BeatKey;
  note: string;
  sceneId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A note, a scene, or both; `sceneId` null unlinks the scene. */
export interface BeatPatch {
  note?: string;
  sceneId?: string | null;
}

export const BEAT_NOTE_MAX = 5_000;

const enc = encodeURIComponent;
const sheetOf = (storyId: string) => `/api/stories/${enc(storyId)}/beats` as const;
const beatOf = (storyId: string, beat: BeatKey) => `/api/stories/${enc(storyId)}/beats/${enc(beat)}` as const;

export function listBeats(storyId: string): Promise<StoryBeat[]> {
  return api<{ beats: StoryBeat[] }>(sheetOf(storyId)).then((data) => data.beats);
}

export function saveBeat(storyId: string, beat: BeatKey, patch: BeatPatch): Promise<StoryBeat> {
  return api<{ beat: StoryBeat }>(beatOf(storyId, beat), { method: 'PUT', body: patch }).then(
    (data) => data.beat,
  );
}

export function clearBeat(storyId: string, beat: BeatKey): Promise<void> {
  return api<void>(beatOf(storyId, beat), { method: 'DELETE' });
}

/* ------------------------------------------------------------------ pure helpers */

/** The sheet by key, for a quick look-up while drawing all fifteen. */
export function beatsByKey(beats: StoryBeat[]): Map<BeatKey, StoryBeat> {
  return new Map(beats.map((beat) => [beat.beat, beat]));
}

export type Verdict = 'on_time' | 'early' | 'late';

export interface Placement {
  /** Where the scene's middle falls, as a share of the book, 0 to 100. */
  percent: number;
  verdict: Verdict;
  /** How far outside the beat's usual place, in points of the book; 0 when on time. */
  offBy: number;
  /** Whether the book's length was the target, or the draft so far because it is already longer. */
  measure: 'target' | 'draft';
}

/**
 * Where a beat's scene falls, against where the beat usually does. The
 * scene's middle is measured in words from the start of the book, over the
 * target length (while the draft is shorter than it) or the draft's own
 * length. Null when there is nothing to measure against yet: no target and
 * no words.
 */
export function placeBeat(
  beat: Pick<Beat, 'place'>,
  place: Pick<ScenePlace, 'wordsBefore' | 'scene'>,
  totalWords: number,
  targetWords: number | null,
): Placement | null {
  const target = targetWords ?? 0;
  const length = Math.max(target, totalWords);
  if (length <= 0) return null;
  const middle = place.wordsBefore + place.scene.wordCount / 2;
  const percent = Math.max(0, Math.min(100, Math.round((middle / length) * 100)));
  const measure = target > totalWords ? 'target' : 'draft';
  if (percent < beat.place.from)
    return { percent, verdict: 'early', offBy: beat.place.from - percent, measure };
  if (percent > beat.place.to) return { percent, verdict: 'late', offBy: percent - beat.place.to, measure };
  return { percent, verdict: 'on_time', offBy: 0, measure };
}

/** "0–1%", "45–55%": a beat's usual place, for a label. */
export function describePlace(beat: Pick<Beat, 'place'>): string {
  return `${beat.place.from}–${beat.place.to}%`;
}
