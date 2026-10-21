# 2026-10-20 · More Room for the Unit Tests

**Where it started:** the session that checked PR #28 the night before,
woken by Rick's answer to its closing question: "Yes: raise Testing
Library's asyncUtilTimeout in frontend/src/test/setup.ts and verify with a
full-width run of the suite."

## Done

- **`frontend/src/test/setup.ts`:** `configure({ asyncUtilTimeout: 5000 })`
  from `@testing-library/react`, with the reason in a comment above it. One
  file: one import widened, one call, six comment lines.
- **The full-width check,** below under Verified.
- **Notes:** this file; the summary's entry and state block; the build log's
  "More Room for the Unit Tests" subsection; a decision-log entry; the
  memory (the state note, the pitfalls bullet, the index); open item 2 of
  `2026-10-19-nine-frontend-updates-checked.md` marked done; the shared
  hand-over note.
- **Committed on `dev`** on top of `a309ca7` (the other session's note of
  the merge into `main`); not pushed, Rick's word pending.

## Decided

- Five seconds, not three: the browser journeys' `expect()` waits five, and
  Vitest's own test budget is fifteen, so a wait inside both brings the
  project no new number; three would have been a guess at tonight's load. A
  test that truly fails now waits five seconds before failing, which is the
  whole cost.
- The wait, not a worker cap: `maxWorkers` would slow the suite on a quiet
  machine and in CI alike, while the wait costs nothing when things are
  quick (decision log).
- Verified at full width under load on purpose: Rick's game was running,
  the same kind of pressure that broke the suite the night before.

## Verified

- `npm run check` in `frontend/`, default workers (27 forks on 28 logical
  CPUs), with AION2 (about 3 GB) running, 57 percent CPU and 2.4 GB of 16 GB
  free before the run: `tsc -b` and `eslint . --max-warnings 0` green; 982
  tests in 86 files passed, coverage 97.74 / 92.33 / 97.69 / 98.79
  (unchanged), 91.4 s with the jsdom environment 59 percent of it; no React
  or act() warning in the log.
- `git diff --stat`: one file, nine insertions, one deletion.

## Not verified

- A second full-width run; one run under heavier load than the night
  before's is the evidence.
- How long the once-failing tests actually waited tonight: Vitest's default
  reporter prints single tests only for failing files, so a render that now
  takes two or three seconds would pass unseen. The 2026-10-19 runs put them
  at 1.6 to 2.4 s under load.
- The Chromium journeys were not rerun (Playwright has its own waits;
  nothing of theirs changed).
- CI's result for the commit once pushed.

## Open / next

1. Rick: "push" for the commit; then `dev` into `main` when he wants (no
   migration; a test-set-up change only).
2. From before: the daughter's run of the setup guide; the live Characters
   page signed in; Neon's compute hours around 2026-10-25 (needs Rick's
   words); ESLint 10 and the other majors one at a time, by hand; Firefox on
   a real desktop; pictures out of Postgres near 0.5 GB.
