import type { SVGProps } from 'react';
import { ICON_PATHS, type IconName } from '../content/icons';

export type { IconName };

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  /** Pixel size; the icon is square. */
  size?: number;
  /**
   * Set when the icon carries meaning on its own; otherwise it is decorative. A button whose
   * only content is the icon names itself with aria-label instead: axe-core 4.14 reads no
   * button name from an SVG title (2026-10-19).
   */
  title?: string;
}

/** One of the site's line icons. Decorative unless given a title. */
export function Icon({ name, size = 20, title, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      focusable="false"
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}
