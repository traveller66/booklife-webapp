// npm run e2e:browsers [-- <playwright options>]
//
// The browser journeys in Firefox and WebKit (Safari's engine), inside
// Microsoft's Playwright image for the same Playwright version as the
// frontend's, on Docker's Linux. The log and the failures' leftovers land in
// tools/browsers/out/ (not in git). Three workers unless told otherwise: six
// filled Docker's 8 GB and hung its engine (2026-10-07).
//
//   npm run e2e:browsers
//   npm run e2e:browsers -- --project=iphone -g "beat sheet"
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const frontend = resolve(here, '../../frontend');
const out = resolve(here, 'out');
mkdirSync(out, { recursive: true });

const { version } = JSON.parse(
  readFileSync(resolve(frontend, 'node_modules/@playwright/test/package.json'), 'utf8'),
);
const options = process.argv.slice(2);
if (!options.some((option) => option.startsWith('--workers'))) options.unshift('--workers=3');

const docker = spawnSync(
  'docker',
  [
    'run',
    '--rm',
    '--ipc=host',
    '-v',
    `${frontend}:/src:ro`,
    '-v',
    `${here}:/tools:ro`,
    '-v',
    `${out}:/out`,
    `mcr.microsoft.com/playwright:v${version}-noble`,
    'bash',
    '/tools/inside.sh',
    ...options,
  ],
  { stdio: 'inherit' },
);
if (docker.error) console.error(docker.error.message);
process.exit(docker.status ?? 1);
