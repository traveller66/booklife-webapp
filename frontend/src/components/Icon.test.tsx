import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ICON_PATHS, iconNames } from '../content/icons';
import { Icon } from './Icon';

describe('Icon', () => {
  it('draws every icon in the set', () => {
    for (const name of iconNames) {
      const { container, unmount } = render(<Icon name={name} />);
      const path = container.querySelector('path');
      expect(path, name).not.toBeNull();
      expect(path).toHaveAttribute('d', ICON_PATHS[name]);
      unmount();
    }
  });

  it('is hidden from assistive technology when decorative', () => {
    const { container } = render(<Icon name="book" />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).not.toHaveAttribute('role');
    expect(svg.querySelector('title')).toBeNull();
    expect(svg).toHaveAttribute('focusable', 'false');
  });

  it('becomes an image with a name when given a title', () => {
    const { container } = render(<Icon name="close" title="Close menu" />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('role', 'img');
    expect(svg).not.toHaveAttribute('aria-hidden');
    expect(svg.querySelector('title')).toHaveTextContent('Close menu');
  });

  it('is square at the requested size, 20 by default', () => {
    const { container, rerender } = render(<Icon name="menu" />);
    expect(container.querySelector('svg')).toHaveAttribute('width', '20');
    expect(container.querySelector('svg')).toHaveAttribute('height', '20');
    rerender(<Icon name="menu" size={32} />);
    expect(container.querySelector('svg')).toHaveAttribute('width', '32');
    expect(container.querySelector('svg')).toHaveAttribute('height', '32');
  });

  it('passes extra attributes through, such as a class name', () => {
    const { container } = render(<Icon name="menu" className="arrow" data-testid="x" />);
    expect(container.querySelector('svg')).toHaveClass('arrow');
    expect(container.querySelector('svg')).toHaveAttribute('data-testid', 'x');
  });
});
