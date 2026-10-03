import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // The repo root has its own package-lock.json (for Prettier and the image
  // tool); without this Next guesses the workspace root and warns.
  turbopack: { root: fileURLToPath(new URL('.', import.meta.url)) },
  // Produces a self-contained server in .next/standalone, which makes the
  // backend easy to run on any Node host or in a container later.
  output: 'standalone',
  // Never advertise the framework.
  poweredByHeader: false,
  // Next 16 writes AGENTS.md and CLAUDE.md into this folder on dev start; the
  // project keeps its own notes for Claude at the repo root.
  agentRules: false,
};

export default nextConfig;
