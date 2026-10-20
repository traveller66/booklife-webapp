// Runs before every test file: adds matchers like toBeInTheDocument().
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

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
