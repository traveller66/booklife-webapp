import type { ReactNode } from 'react';

export const metadata = {
  title: 'BookLife API',
  robots: { index: false, follow: false },
};

// This backend is an API. The only page is a small "it's running" notice at /.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          fontFamily: 'system-ui, sans-serif',
          background: '#edf3f8',
          color: '#1b2a44',
        }}
      >
        {children}
      </body>
    </html>
  );
}
