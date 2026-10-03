import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// https://vitest.dev/config/
export default defineConfig({
  resolve: {
    // The same "@/..." alias tsconfig.json gives the app code.
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
    // Tests must never read a developer's real .env.local.
    env: { NODE_ENV: 'test' },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**'],
      reporter: ['text', 'html'],
      reportsDirectory: './coverage',
      // Project rule (CLAUDE.md): 85% minimum, across the board.
      thresholds: { lines: 85, functions: 85, branches: 85, statements: 85 },
    },
  },
});
