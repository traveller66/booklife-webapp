import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RELEASE_AFTER_MS, saveFile } from './save-file';

describe('saveFile', () => {
  let created: Blob[];
  let revoked: string[];
  let clicked: HTMLAnchorElement[];

  beforeEach(() => {
    vi.useFakeTimers();
    created = [];
    revoked = [];
    clicked = [];
    // jsdom has neither; the browser's own are what the page uses.
    URL.createObjectURL = vi.fn((blob: Blob) => {
      created.push(blob);
      return `blob:http://localhost/file-${created.length}`;
    });
    URL.revokeObjectURL = vi.fn((url: string) => void revoked.push(url));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('clicks a hidden link to the file, named and typed, and leaves nothing behind on the page', async () => {
    saveFile('The Lane.txt', 'text/plain;charset=utf-8', '﻿The mist came down.');
    expect(clicked).toHaveLength(1);
    const [link] = clicked;
    expect(link!.download).toBe('The Lane.txt');
    expect(link!.getAttribute('href')).toBe('blob:http://localhost/file-1');
    expect(link!.hidden).toBe(true);
    expect(link!.isConnected).toBe(false);
    expect(document.querySelectorAll('a[download]')).toHaveLength(0);
    expect(created[0]!.type).toBe('text/plain;charset=utf-8');
    // The bytes, since decoding drops a byte-order mark: UTF-8's EF BB BF, then the words.
    const bytes = new Uint8Array(await created[0]!.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toBe('The mist came down.');
  });

  it('lets the object URL go, but only once the browser has had time to take the file', () => {
    saveFile('a.md', 'text/markdown;charset=utf-8', '# A');
    vi.advanceTimersByTime(RELEASE_AFTER_MS - 1);
    expect(revoked).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(revoked).toEqual(['blob:http://localhost/file-1']);
  });

  it('keeps a hostile name as the download attribute only, never as markup', () => {
    saveFile('"><img src=x onerror=alert(1)>.txt', 'text/plain', 'x');
    expect(clicked[0]!.download).toBe('"><img src=x onerror=alert(1)>.txt');
    expect(document.querySelector('img')).toBeNull();
  });
});

describe('saveFile with bytes', () => {
  it('hands the browser a zip’s bytes as they are', async () => {
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      created.push(blob);
      return 'blob:http://localhost/zip-1';
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    saveFile('Mist.zip', 'application/zip', new Uint8Array([0x50, 0x4b, 3, 4]));
    expect(click).toHaveBeenCalledTimes(1);
    expect(created[0]!.type).toBe('application/zip');
    expect([...new Uint8Array(await created[0]!.arrayBuffer())]).toEqual([0x50, 0x4b, 3, 4]);
    vi.restoreAllMocks();
  });
});
