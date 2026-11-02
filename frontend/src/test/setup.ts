// Runs before every test file: adds matchers like toBeInTheDocument().
import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// findBy* and waitFor give up after 1 s by default. With the whole suite in
// parallel on a loaded PC (27 forked jsdom workers, a few GB of memory free),
// a page's first render after a fake fetch can take longer than that, and
// three or four tests then fail at random (2026-10-19, on the old and the new
// package versions alike). Five seconds is the patience the browser journeys'
// expect() has; a test that truly fails waits that long and no longer.
configure({ asyncUtilTimeout: 5000 });

// jsdom has no showModal/close on <dialog>; AppShell calls them.
if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
}

// jsdom's scrollTo only logs "not implemented"; AppShell calls it on navigation.
Object.defineProperty(window, 'scrollTo', { value: () => {}, writable: true });

// jsdom has no canvas: getContext() answers null and logs "not implemented" every time.
// axe-core 4.14's icon-ligature check asks for one on every run; answer null quietly.
if (typeof HTMLCanvasElement !== 'undefined') {
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: () => null, writable: true });
}

afterEach(() => {
  cleanup();
});
