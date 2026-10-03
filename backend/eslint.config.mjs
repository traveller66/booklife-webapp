import js from '@eslint/js';
import globals from 'globals';
import security from 'eslint-plugin-security';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
  globalIgnores(['.next/**', 'node_modules/**', 'coverage/**', 'next-env.d.ts']),
  {
    files: ['**/*.{ts,tsx,mjs}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      // Flags the classic Node footguns: eval, unsafe regexes, child_process
      // with variables, non-literal fs paths, object injection sinks.
      security.configs.recommended,
    ],
    languageOptions: {
      globals: globals.node,
    },
  },
]);
