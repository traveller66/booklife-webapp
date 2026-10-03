import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandMark } from './BrandMark';

describe('BrandMark', () => {
  it('is decorative: the text beside it carries the name', () => {
    const { container } = render(<BrandMark />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
  });

  it('is 32 pixels square by default and scales to the size given', () => {
    const { container, rerender } = render(<BrandMark />);
    expect(container.querySelector('svg')).toHaveAttribute('width', '32');
    expect(container.querySelector('svg')).toHaveAttribute('height', '32');
    rerender(<BrandMark size={28} />);
    expect(container.querySelector('svg')).toHaveAttribute('width', '28');
  });

  it('draws two pairs of wings and a body', () => {
    const { container } = render(<BrandMark />);
    expect(container.querySelectorAll('g path')).toHaveLength(4);
    expect(container.querySelector('rect')).not.toBeNull();
  });
});
