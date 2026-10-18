import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetAllDrafts, forgetDraft, recallDraft, rememberDraft, worthRestoring } from './drafts';

const SCENE = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const OTHER = '11111111-1111-4111-8111-111111111111';
const at = new Date('2026-10-18T09:00:00.000Z');

describe('drafts kept in the browser', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('remembers the title and the prose, by scene, with when, and recalls them', () => {
    rememberDraft(SCENE, { body: 'She waited.', title: 'The Lane' }, at);
    expect(recallDraft(SCENE)).toEqual({
      patch: { title: 'The Lane', body: 'She waited.' },
      at: at.toISOString(),
    });
    expect(recallDraft(OTHER)).toBeNull();
    expect(localStorage.getItem(`booklife:draft:${SCENE}`)).toContain('She waited.');
  });

  it('keeps nothing but the words: a patch of details only forgets the draft', () => {
    rememberDraft(SCENE, { body: 'Words.' }, at);
    rememberDraft(SCENE, { summary: 'An outline card.', tension: 3 }, at);
    expect(recallDraft(SCENE)).toBeNull();
    rememberDraft(SCENE, { body: 'Words.', summary: 'Not kept.' }, at);
    expect(recallDraft(SCENE)?.patch).toEqual({ body: 'Words.' });
  });

  it('forgets one scene, or every scene, and nothing else in storage', () => {
    localStorage.setItem('booklife:other-setting', 'kept');
    rememberDraft(SCENE, { body: 'A' }, at);
    rememberDraft(OTHER, { body: 'B' }, at);
    forgetDraft(SCENE);
    expect(recallDraft(SCENE)).toBeNull();
    expect(recallDraft(OTHER)?.patch.body).toBe('B');
    forgetAllDrafts();
    expect(recallDraft(OTHER)).toBeNull();
    expect(localStorage.getItem('booklife:other-setting')).toBe('kept');
  });

  it('treats anything malformed as no draft, and clears it', () => {
    for (const raw of [
      'not json',
      '42',
      'null',
      '{"at":"2026-10-18T09:00:00.000Z"}',
      '{"patch":{"body":"x"},"at":"yesterday"}',
      '{"patch":{"body":7},"at":"2026-10-18T09:00:00.000Z"}',
      '{"patch":{"title":["a"]},"at":"2026-10-18T09:00:00.000Z"}',
      '{"patch":{},"at":"2026-10-18T09:00:00.000Z"}',
      '{"patch":{"summary":"x"},"at":"2026-10-18T09:00:00.000Z"}',
    ]) {
      localStorage.setItem(`booklife:draft:${SCENE}`, raw);
      expect(recallDraft(SCENE), raw).toBeNull();
      expect(localStorage.getItem(`booklife:draft:${SCENE}`), raw).toBeNull();
    }
  });

  it('never throws when storage is full or forbidden', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    expect(() => rememberDraft(SCENE, { body: 'A' }, at)).not.toThrow();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('forbidden');
    });
    expect(recallDraft(SCENE)).toBeNull();
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('forbidden');
    });
    expect(() => forgetDraft(SCENE)).not.toThrow();
    expect(() => forgetAllDrafts()).not.toThrow();
  });

  it('offers back only what the server still lacks', () => {
    const scene = { title: 'The Lane', body: 'She waited.' };
    expect(worthRestoring(null, scene)).toBeNull();
    expect(worthRestoring({ patch: { body: 'She waited.' }, at: at.toISOString() }, scene)).toBeNull();
    expect(
      worthRestoring(
        { patch: { title: 'The Lane', body: 'She waited. Then left.' }, at: at.toISOString() },
        scene,
      ),
    ).toEqual({ patch: { body: 'She waited. Then left.' }, at: at.toISOString() });
    expect(worthRestoring({ patch: { title: 'Dawn' }, at: at.toISOString() }, scene)).toEqual({
      patch: { title: 'Dawn' },
      at: at.toISOString(),
    });
  });
});
