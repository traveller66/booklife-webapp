/**
 * The site's small line icons, drawn on a 24-unit grid for a 1.75 stroke.
 * Add an icon by adding a key here; site.ts refers to icons by these names
 * and the Icon component draws them.
 */
export const ICON_PATHS = {
  book: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5Zm0 0v15M8 7h8M8 10.5h6',
  people:
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9a6 6 0 0 1 12 0M16 4.3a3.5 3.5 0 0 1 0 6.4M17 14a5 5 0 0 1 4 5',
  palette:
    'M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-2 0-1.2-.6-1.6-.6-2.5 0-1 .8-1.5 1.8-1.5h1.3A4.5 4.5 0 0 0 21 10.5C21 6.4 17 3 12 3ZM7.5 12a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm2.5-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm5 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-4.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM12 12h.01',
  notebook: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm3 0v18M12 8h4m-4 4h4',
  sparkle:
    'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8ZM5 18l.7 1.8L7.5 20.5l-1.8.7L5 23l-.7-1.8-1.8-.7 1.8-.7Z',
  seed: 'M12 21v-6m0 0c-4 0-7-3-7-7 4 0 7 3 7 7Zm0 0c4 0 7-3 7-7-4 0-7 3-7 7Z',
  leaf: 'M5 19C5 10 11 5 20 5c0 9-5 15-14 15m0 0 8-8',
  flower:
    'M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0-10v4m0 6v8m-6-11 3.5 2M18 10l-3.5 2M6 16l3.5-2M18 16l-3.5-2M8 20c1.5-1 3-1 4 0 1-1 2.5-1 4 0',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6 6 18',
  arrowRight: 'M5 12h14m-6-6 6 6-6 6',
  arrowLeft: 'M19 12H5m6 6-6-6 6-6',
  chevronDown: 'm6 9 6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  check: 'm5 12 5 5L20 7',
  archive: 'M4 4h16v4H4Zm1 4v11.5a.5.5 0 0 0 .5.5h13a.5.5 0 0 0 .5-.5V8M10 12h4',
  trash: 'M5 7h14M9 7V4h6v3M8 7l.7 13h6.6L16 7M10 11v6m4-6v6',
  pen: 'M4 20h4l11-11a2.1 2.1 0 0 0-3-3L5 17l-1 3Zm10.5-12.5 3 3',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  arrowUp: 'M12 19V5m-6 6 6-6 6 6',
  arrowDown: 'M12 5v14m6-6-6 6-6-6',
  download: 'M12 4v11m-5-5 5 5 5-5M5 20h14',
  corkboard: 'M4 4h7v7H4Zm9 0h7v7h-7ZM4 13h7v7H4Zm9 0h7v7h-7Z',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  globe:
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3.5 9h17m-17 6h17M12 3c-2.2 2.4-3.4 5.4-3.4 9s1.2 6.6 3.4 9c2.2-2.4 3.4-5.4 3.4-9S14.2 5.4 12 3Z',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  eyeOff:
    'M4 4l16 16M10.2 5.7a9 9 0 0 1 1.8-.2c6 0 9.5 6.5 9.5 6.5a16.5 16.5 0 0 1-2.9 3.7M6.6 6.9A16 16 0 0 0 2.5 12S6 18.5 12 18.5a8.8 8.8 0 0 0 4.9-1.5M9.9 9.9a3 3 0 0 0 4.2 4.2',
} as const;

export type IconName = keyof typeof ICON_PATHS;

export const iconNames = Object.keys(ICON_PATHS) as IconName[];
