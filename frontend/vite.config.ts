import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/  ·  https://vitest.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // 5174, not Vite's default 5173, so BookLife and SpaceLife can run together.
    port: 5174,
    strictPort: true,
    // Requests to /api/... are forwarded to the backend in development, so the
    // site can use relative URLs and no CORS setup is needed locally.
    // Phase 1 makes no API calls; this is ready for phase 2.
    proxy: {
      '/api': 'http://localhost:8457',
    },
  },
  preview: {
    // The production preview (what the browser journeys run against) is a
    // static host like Vercel: no proxy, so /api/... gets index.html and the
    // site shows its "out of reach" notice. Without this, preview would
    // inherit server.proxy above and quietly reach a backend left running.
    proxy: {},
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    // A whole page checked by axe in jsdom takes 1.5 to 5 seconds while the
    // suite runs in parallel (the beat sheet crossed Vitest's 5 s default
    // once Jot joined every page); a slower CI machine needs room as well.
    testTimeout: 15_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      // The mount point only runs in a browser; the test helpers are not the product.
      exclude: ['src/main.tsx', 'src/test/**', 'src/**/*.test.{ts,tsx}', 'src/vite-env.d.ts'],
      reporter: ['text', 'html'],
      reportsDirectory: './coverage',
      // Project rule (CLAUDE.md): 85% minimum, across the board. Below this, `npm run check` fails.
      thresholds: {
        lines: 85,
        functions: 85,
        branches: 85,
        statements: 85,
      },
    },
  },
});
