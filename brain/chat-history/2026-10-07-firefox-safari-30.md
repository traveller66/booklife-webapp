# 2026-10-07 · Step 30: Firefox and Safari

**Where it started:** Rick had merged step 29 to `main` (PR #17) and
started a new session with "continue". Shown the plan for step 30 (the
five Firefox and Safari failures to look into, and the seven the harness
could not do), he said "go ahead".

## Done

- `500b816`: step 29's three backend tests through Prettier. They had gone
  in unformatted, so CI's format check was failing on `dev` and `main`.
- `e05e014`, **30a**: the beat sheet's explanation hangs from the beat's
  whole head below 60rem, so it can no longer run off an iPhone (206 px
  before).
- `732969d`, **30b**: smooth scrolling rests while a corkboard card is
  carried, so dnd-kit's autoscroll moves the page in Firefox and Safari.
- `03d80f7`, **30c**: `npm run e2e:browsers` runs every journey in Firefox
  and WebKit inside Microsoft's Playwright image; reduced motion and twice
  the time budget there; a whole PNG for Art Grab; Chromium-only harness
  features kept to Chromium; `isPhone(info)`; the corkboard drag journey's
  window taller than the board.
- The notes: build log step 30, decision log, overview, the end-to-end
  checklist, the command reference (also its stale `schemaVersion` 10, now
  11), this file.

## Decided

- Firefox and WebKit run by hand in Docker with reduced motion, not in CI
  and not with motion (decision log 2026-10-07). Headless they paint the
  moving forest at a frame or two a second: Firefox 2.2, WebKit 0.2 to
  1.1; with reduced motion, 60.
- The story "deleted in Safari" and Tesni's timeouts were that, not code.
  The delete worked every time (the trace shows the dialog, the DELETE and
  the shelf); the journey ran out of its 30 s.
- WebKit on Windows is not a stand-in for Safari: it repaints this site at
  1.5 s a frame even with nothing moving. Firefox will not launch on this
  machine (`spawn UNKNOWN`).

## Verified

- Frontend `npm run check`: 940 tests, coverage 97.7 / 92.34 / 97.68 /
  98.79 (a first run failed two untouched Art Grab tests under load; both
  passed alone and in the full rerun).
- Backend `npm run check` against the Docker Postgres at V11: 1095 tests,
  99.95 / 99.43 / 100 / 100. Root `format:check` clean.
- Chromium journeys: 110 passed, 4 skipped (run alone; an earlier run lost
  7 phone journeys to the Docker engine waking up under it).
- Firefox and WebKit, the final run: 160 passed, 11 skipped by design, none
  failed, 9.7 minutes. The run before: 157 passed, 3 failed, fixed as above.
  The first of the session (six workers, before any fix) hung Docker.
- Each fix failed first: the beat sheet check (596 px against 372 on the
  iPhone), the autoscroll journey in WebKit. Frame rates measured in the
  Docker image; the corkboard's layout sampled (steady, so the drag's miss
  was autoscroll, not fonts); the old PNG shown corrupt and the new one
  decoded.

## Not verified

- On real devices: whether Safari on an iPhone or a Mac, and Firefox with a
  graphics card, move the forest smoothly. The cost is real in software
  (three big SVG blurs under a moving mask); nothing here says how a real
  GPU copes. Tesni's hunt has only ever run in Chromium.
- `tools/browsers/run.mjs` has no unit tests; the runs are its test.
- Live: step 30 is on `dev`, waiting for Rick's PR to `main` (no
  migration, so any order is safe).

## Incidents

- Six Playwright workers in Docker filled its 8 GB VM at 07:40 and the
  engine stopped answering, with Rick's local Postgres inside it. Rick was
  asked whether Docker could be restarted; before he answered, it recovered
  by itself at about 08:39. The stuck test container was stopped. The
  runner now uses three workers by default.

## After the step

- Rick merged `dev` into `main` (PR #19). The live site served the new
  bundle (`index-Bs3VI5Oo.js`, the same as a local build) and health said
  `schemaVersion` 11.
- Rick has no iPhone, so Safari on a real phone stays unverified.
- The four Dependabot PRs from 2026-10-04, on Rick's "yes" (he did not
  know how to close them): `gitleaks-action` 2 → 3 made by hand on `dev`
  (one line in `ci.yml`, as Dependabot's PR had it). The plan was then
  to delete the four PRs' branches, which closes them, but they were
  already gone from GitHub (`git ls-remote`): closed by Rick or by
  Dependabot itself in the minutes before. Nothing of theirs is lost: the
  two grouped majors could not install (majors are done by hand, decision
  log 2026-10-04), `upload-artifact` 7 was already on `dev`, and gitleaks
  is now there. `wip/step-29-status` deleted (all of it in `dev` and
  `main`).

## Open / next

1. **Settled:** PR #20's checks, from Rick's screenshot: all seven CI jobs
   green (format, frontend, browser journeys, backend, migrations,
   dependency audit, secrets and code scanning with gitleaks v3) and
   Vercel's. CI showed 7 annotations, not seen here; worth a look next
   time (likely deprecation warnings from other actions).
2. **Firefox on a real desktop** (Rick, if he has it): the live home page:
   does the forest move smoothly, and does Tesni run in? Safari needs an
   iPhone or a Mac. If the forest stutters, a step to make
   the mist cheaper to paint (pre-blurred shapes instead of SVG blur
   filters under the moving mask).
3. From before: step 29 on the live site (a stamp, a chapter read as one);
   download a story both ways (step 27); the corkboard with a real finger
   (step 28).
4. **Majors, one at a time, when their ecosystems allow** (`npm outdated`
   in each folder): TypeScript 7, ESLint 10, Vite 8, react-router 8 and
   the rest of Dependabot's 2026-10-04 list.
5. **Maybe:** a year's `immutable` cache for `/assets/*`; a .docx download;
   the stamp in the binder; the whole book as one page.
