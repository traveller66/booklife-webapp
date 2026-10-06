import { fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { tesni as copy } from '../content/site';
import { TesniButton } from './TesniButton';
import { TesniContext } from './tesni-context';

function renderWith(out: boolean, onPress?: () => void) {
  const toggle = vi.fn();
  const utils = render(
    <TesniContext.Provider value={{ out, toggle }}>
      <TesniButton onPress={onPress} />
    </TesniContext.Provider>,
  );
  return { ...utils, toggle };
}

describe('TesniButton', () => {
  it('says "Call Tesni" while she is away, and calls her', () => {
    const { toggle } = renderWith(false);
    const button = screen.getByRole('button', { name: copy.call });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveAttribute('data-out', 'false');
    expect(button).not.toHaveAttribute('aria-pressed'); // the words say what a press does
    fireEvent.click(button);
    expect(toggle).toHaveBeenCalledOnce();
  });

  it('says "Spray Tesni" while she is out', () => {
    renderWith(true);
    expect(screen.getByRole('button', { name: copy.spray })).toHaveAttribute('data-out', 'true');
  });

  it('runs onPress after the switch (the menu sheet closes itself with it)', () => {
    const order: string[] = [];
    const toggle = vi.fn(() => order.push('toggle'));
    render(
      <TesniContext.Provider value={{ out: false, toggle }}>
        <TesniButton onPress={() => order.push('press')} />
      </TesniContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: copy.call }));
    expect(order).toEqual(['toggle', 'press']);
  });

  it('is a harmless "Call Tesni" outside the site’s shell', () => {
    render(<TesniButton />);
    expect(() => fireEvent.click(screen.getByRole('button', { name: copy.call }))).not.toThrow();
  });

  it('has no axe violations, away or out', async () => {
    for (const out of [false, true]) {
      const { container, unmount } = renderWith(out);
      const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
      expect(results.violations.map((v) => v.id)).toEqual([]);
      unmount();
    }
  });
});
