import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { auth } from '../content/site';
import { REPEAT_EVERY } from '../lib/celebrations';
import { fire } from '../lib/confetti';
import { fakeApi, type FakeApi } from '../test/fake-api';
import { renderAt } from '../test/render';

/**
 * The content is stood in for here, so the tests name a birthday of their
 * own (Sam, someone@example.com, 3 November) and never Natahlia's address;
 * the mechanism is the same. The sound is stood in for too: the Web Audio
 * API is not in jsdom, and lib/fanfare.ts has its own tests.
 */
vi.mock('../content/site', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../content/site')>();
  return {
    ...actual,
    celebrations: [
      {
        // The SHA-256 of someone@example.com.
        emailFingerprint: '72497f475e4f76d0b28f57c73a084ece576d170874eba3ee2609d9afe4b71aab',
        month: 11,
        day: 3,
        heading: 'Happy Birthday, Sam!',
        text: 'Have a lovely day.',
      },
    ],
  };
});

const { playFanfare, stopFanfare } = vi.hoisted(() => {
  const stopFanfare = vi.fn();
  return { stopFanfare, playFanfare: vi.fn(() => stopFanfare) };
});
vi.mock('../lib/fanfare', () => ({ playFanfare }));
// The cannons are the real ones, watched, so a volley can be counted whatever has fallen.
vi.mock('../lib/confetti', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/confetti')>();
  return { ...actual, fire: vi.fn(actual.fire) };
});

/** A stand-in AudioContext: running unless a test says it waits for a gesture. */
class FakeAudioContext {
  static next: 'running' | 'suspended' = 'running';
  static made: FakeAudioContext[] = [];
  state: 'running' | 'suspended' | 'closed' = FakeAudioContext.next;
  resume = vi.fn(() => {
    this.state = 'running';
    return Promise.resolve();
  });
  close = vi.fn(() => {
    this.state = 'closed';
    return Promise.resolve();
  });
  constructor() {
    FakeAudioContext.made.push(this);
  }
}

const card = () => screen.queryByRole('dialog', { name: 'Happy Birthday, Sam!' });
const findCard = () => screen.findByRole('dialog', { name: 'Happy Birthday, Sam!' });

describe('BirthdayGreeting', () => {
  let api: FakeApi;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(2026, 10, 3, 9, 0));
    FakeAudioContext.next = 'running';
    FakeAudioContext.made = [];
    vi.stubGlobal('AudioContext', FakeAudioContext);
    api = fakeApi();
    api.account.displayName = 'Sam';
    api.account.email = 'someone@example.com';
  });

  afterEach(() => {
    api.restore();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.useRealTimers();
    Reflect.deleteProperty(window, 'matchMedia');
  });

  it('greets Sam on 3 November, with the words, and Hooray! closes it', async () => {
    renderAt('/about');
    const party = await findCard();
    expect(party).toHaveAttribute('open');
    expect(
      within(party).getByRole('heading', { level: 2, name: 'Happy Birthday, Sam!' }),
    ).toBeInTheDocument();
    expect(within(party).getByText('Have a lovely day.')).toBeInTheDocument();
    expect(party.querySelector('canvas')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(within(party).getByRole('button', { name: 'Hooray!' }));
    expect(card()).not.toBeInTheDocument();
  });

  it('plays the fanfare once a card is up, when the browser allows it at once', async () => {
    renderAt('/about');
    await findCard();
    expect(FakeAudioContext.made).toHaveLength(1);
    expect(playFanfare).toHaveBeenCalledTimes(1);
    expect(playFanfare).toHaveBeenCalledWith(FakeAudioContext.made[0]);
  });

  it('waits for the first click or key when the browser holds the sound back, then plays it once', async () => {
    FakeAudioContext.next = 'suspended';
    renderAt('/about');
    await findCard();
    expect(playFanfare).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    const [context] = FakeAudioContext.made;
    expect(context.resume).toHaveBeenCalledTimes(1);
    await act(async () => {}); // the resume settles
    expect(playFanfare).toHaveBeenCalledTimes(1);
    // A later key does not start it again.
    fireEvent.keyDown(document.body, { key: 'a' });
    expect(context.resume).toHaveBeenCalledTimes(1);
    expect(playFanfare).toHaveBeenCalledTimes(1);
  });

  it('is quiet, and still a party, where the browser has no Web Audio', async () => {
    vi.stubGlobal('AudioContext', undefined);
    renderAt('/about');
    expect(await findCard()).toBeInTheDocument();
    expect(playFanfare).not.toHaveBeenCalled();
  });

  it('greets no one else', async () => {
    api.account.email = 'writer@example.com';
    renderAt('/about');
    expect(await screen.findByRole('button', { name: auth.header.signOut })).toBeInTheDocument();
    await act(async () => {});
    expect(card()).not.toBeInTheDocument();
    expect(FakeAudioContext.made).toHaveLength(0);
  });

  it('greets Sam on no other day', async () => {
    vi.setSystemTime(new Date(2026, 10, 4, 9, 0));
    renderAt('/about');
    expect(await screen.findByRole('button', { name: auth.header.signOut })).toBeInTheDocument();
    await act(async () => {});
    expect(card()).not.toBeInTheDocument();
  });

  it('greets no one who is signed out', async () => {
    api.signedIn = false;
    renderAt('/about');
    expect(await screen.findByRole('link', { name: auth.header.signIn })).toBeInTheDocument();
    await act(async () => {});
    expect(card()).not.toBeInTheDocument();
  });

  it('comes back half an hour later, and not before, each time a fresh card with the tune again', async () => {
    renderAt('/about');
    const first = await findCard();
    fireEvent.click(within(first).getByRole('button', { name: 'Hooray!' }));
    expect(card()).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(REPEAT_EVERY - 60_000);
    });
    expect(card()).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    const second = card();
    expect(second).toBeInTheDocument();
    expect(second).not.toBe(first);
    expect(playFanfare).toHaveBeenCalledTimes(2);
    expect(stopFanfare).toHaveBeenCalledTimes(1); // the first tune is stopped as the second starts
    expect(FakeAudioContext.made).toHaveLength(1); // one context for the visit
  });

  it('stops coming back once the day is over', async () => {
    vi.setSystemTime(new Date(2026, 10, 3, 23, 45));
    renderAt('/about');
    const first = await findCard();
    fireEvent.click(within(first).getByRole('button', { name: 'Hooray!' }));
    act(() => {
      vi.advanceTimersByTime(REPEAT_EVERY); // 00:15 on the 4th
    });
    expect(card()).not.toBeInTheDocument();
  });

  it('goes, tune and all, when Sam signs out, and does not come back', async () => {
    renderAt('/about');
    await findCard();
    const main = within(screen.getByRole('navigation', { name: 'Main' }));
    fireEvent.click(main.getByRole('button', { name: auth.header.signOut }));
    await waitFor(() => expect(card()).not.toBeInTheDocument());
    expect(stopFanfare).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(REPEAT_EVERY);
    });
    expect(card()).not.toBeInTheDocument();
  });

  it('lets go of the speakers when the site is left', async () => {
    const { unmount } = renderAt('/about');
    await findCard();
    unmount();
    expect(FakeAudioContext.made[0].close).toHaveBeenCalledTimes(1);
  });

  describe('the confetti', () => {
    const frames: FrameRequestCallback[] = [];
    let paper: {
      fillStyle: string;
      clearRect: ReturnType<typeof vi.fn>;
      save: ReturnType<typeof vi.fn>;
      restore: ReturnType<typeof vi.fn>;
      translate: ReturnType<typeof vi.fn>;
      rotate: ReturnType<typeof vi.fn>;
      fillRect: ReturnType<typeof vi.fn>;
      beginPath: ReturnType<typeof vi.fn>;
      arc: ReturnType<typeof vi.fn>;
      fill: ReturnType<typeof vi.fn>;
    };

    beforeEach(() => {
      frames.length = 0;
      paper = {
        fillStyle: '',
        clearRect: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        rotate: vi.fn(),
        fillRect: vi.fn(),
        beginPath: vi.fn(),
        arc: vi.fn(),
        fill: vi.fn(),
      };
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
        () => paper as unknown as CanvasRenderingContext2D,
      );
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
        frames.push(callback);
        return frames.length;
      });
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    });

    /** Runs the next frame, `ms` after the last. */
    let clock = 0;
    const frame = (ms = 16) => {
      clock += ms;
      const next = frames.shift();
      act(() => next?.(clock));
    };

    it('sizes the canvas to the window, fires both cannons, and draws every frame', async () => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1000 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 700 });
      renderAt('/about');
      const party = await findCard();
      const stage = party.querySelector('canvas')!;
      expect(stage.width).toBe(1000);
      expect(stage.height).toBe(700);
      expect(frames).toHaveLength(1);
      frame();
      expect(paper.clearRect).toHaveBeenCalledWith(0, 0, 1000, 700);
      // Two cannons of a hundred each, every piece drawn as a strip or a dot.
      expect(paper.save).toHaveBeenCalledTimes(200);
      expect(paper.fillRect.mock.calls.length + paper.arc.mock.calls.length).toBe(200);
      expect(frames).toHaveLength(1); // the next frame is asked for
    });

    it('fires a smaller volley every second and a half while the card is up', async () => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1000 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 700 });
      renderAt('/about');
      await findCard();
      expect(fire).toHaveBeenCalledTimes(2); // both cannons, a hundred each on a stage this wide
      expect(vi.mocked(fire).mock.calls[0][1]).toBe(100);
      for (let i = 0; i < 93; i += 1) frame(16); // 1,488 ms
      expect(fire).toHaveBeenCalledTimes(2);
      frame(16); // 1,504 ms
      expect(fire).toHaveBeenCalledTimes(4);
      expect(vi.mocked(fire).mock.calls[2][1]).toBe(35);
      // A tab back from the background does not jump: a frame counts for 50 ms at most.
      for (let i = 0; i < 29; i += 1) frame(1000); // 1,450 ms of them
      expect(fire).toHaveBeenCalledTimes(4);
      frame(1000);
      expect(fire).toHaveBeenCalledTimes(6);
    });

    it('stops drawing when the card closes', async () => {
      renderAt('/about');
      const party = await findCard();
      fireEvent.click(within(party).getByRole('button', { name: 'Hooray!' }));
      expect(window.cancelAnimationFrame).toHaveBeenCalled();
    });

    it('keeps still for someone who prefers reduced motion', async () => {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: () => ({ matches: true }),
      });
      renderAt('/about');
      await findCard();
      expect(window.requestAnimationFrame).not.toHaveBeenCalled();
      expect(paper.clearRect).not.toHaveBeenCalled();
    });

    it('does without a canvas the browser cannot draw on', async () => {
      vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(() => null);
      renderAt('/about');
      await findCard();
      expect(window.requestAnimationFrame).not.toHaveBeenCalled();
    });
  });

  it('has no axe violations with the card up', async () => {
    const { container } = renderAt('/about');
    await findCard();
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
