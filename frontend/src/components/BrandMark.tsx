/** The BookLife butterfly: an open book whose pages are wings. */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="bl-wing" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--sky-400)" />
          <stop offset="1" stopColor="var(--blue-600)" />
        </linearGradient>
      </defs>
      <g fill="url(#bl-wing)">
        <path d="M31 33c-6-10-14-15-20-13-6 2-5 12 2 17 6 4 12 3 18-4z" />
        <path d="M33 33c6-10 14-15 20-13 6 2 5 12-2 17-6 4-12 3-18-4z" />
        <path d="M31 35c-5 7-11 10-15 8-4-2-2-9 3-11 4-2 8-1 12 3z" opacity=".8" />
        <path d="M33 35c5 7 11 10 15 8 4-2 2-9-3-11-4-2-8-1-12 3z" opacity=".8" />
      </g>
      <rect x="30.5" y="24" width="3" height="22" rx="1.5" fill="var(--honey)" />
      <path
        d="M32 24c-2-4-5-6-7-7M32 24c2-4 5-6 7-7"
        stroke="var(--honey)"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
