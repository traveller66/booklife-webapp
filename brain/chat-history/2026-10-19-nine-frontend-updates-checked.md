# 2026-10-19 · The Nine Frontend Updates, Checked

**Where it started:** a side session started by the day's Dependabot session,
with the twelve-update frontend pull request as its task, to begin once Rick
had pushed `dev`. By the time the plan was ready the pull request had changed
shape, and before "go" came Rick had merged it himself; his "merged" here was
the go, and "when done save for the night" the close.

## Done

- **The branch found, twice.** `origin/dev` had `93596b3` (Rick's push, 21:16
  CDT) and a minute later `4a5e2fc` (the notes of the push). Dependabot's
  twelve-update branch (`frontend-2f632abdad`, PR #26, cut from `02d1321`)
  would have conflicted in `frontend/package.json` and the lockfile with the
  six updates already on `dev` (`git merge-tree --write-tree --name-only dev
  <branch>` says so without touching the tree); three minutes after the push
  Dependabot deleted it and opened PR #28 from `frontend-bd3c3ca83d`
  (`1eb4b9a`, cut from `4a5e2fc`, nine updates, a clean merge). The plan went
  to Rick as eight numbered steps, the merge and the push offered to him.
- **Rick's merges, 22:26 CDT:** PR #27 (`dev` into `main`, `6c78a95`) and
  PR #28 (`d44494a`), both on GitHub. Local `dev` fast-forwarded to his;
  nothing was left to merge here.
- **`npm ci`** in `frontend/`: 378 packages, no vulnerabilities; React and
  react-dom 19.3.1, @axe-core/playwright 4.14.0, @playwright/test and
  playwright-core 1.64.1, Vitest and @vitest/coverage-v8 5.0.5, jsdom
  30.1.3, marked 18.1.1, typescript-eslint 8.71.2 installed. `npx playwright
  install chromium` had nothing to do: Chromium 156 (`chromium-1248`) serves
  1.64.1 too.
- **The check and the journeys,** below under Verified; no file of the app or
  its tests changed.
- **Notes:** this file; the summary's entry and state block; the build log's
  "Dependabot's Nine Frontend Updates · Checked" subsection; a paragraph in
  the decision log's 2026-10-19 entry on judging load-bound failures; the
  memory (the state note, two pitfalls); a hand-over note in the shared
  side-session folder.

## Decided

- Rick's "merged" stood for "go": the bump was his merge on CI's word, and
  the check here is the second opinion the working agreement asks for.
- A failure that appears only when the whole suite runs at full width is
  judged three ways before a bump is blamed: the failing files alone, the
  same suite with the previous versions put back (`npm install --no-save`,
  `npm ci` after), and the suite on fewer workers. The bump is cleared when
  the previous versions fail the same way. Nothing in the tests was changed
  for it; raising Testing Library's one-second wait (`asyncUtilTimeout`), as
  `testTimeout` was raised to 15 s for the same reason, is Rick's call
  (decision log).
- The Firefox and WebKit Docker run was skipped again: no journey changed.
- "Save for the night" was read as the other session read it the same
  evening: the notes committed and pushed to `dev`.

## Verified

- Typecheck (`tsc -b`) and lint (`eslint . --max-warnings 0`) green on
  `d44494a`.
- `npm run check`'s test step at full width (Vitest's default of 27 forked
  workers on 28 logical CPUs, 4.7 GB of 16 GB memory free with Edge, Steam
  and Razer resident): 979 of 982 passed in 56 s; the three failures were
  `findByText` of an empty-state message after a fake-API fetch
  (PicturesStrip, ArtPage, CorkboardView), each test 1.6 to 2.4 s, the DOM
  at the one-second wait showing only the forest backdrop. No act() or other
  React warning in the log. The three files alone: 39 tests, 18 s, green. A
  second full run: four failed (RequireSignIn, FamilyPage, ArtPage,
  CorkboardView), 92 s, the jsdom environment 45 percent of it.
- The same suite with Vitest and its coverage 5.0.3, React and react-dom
  19.3.0 and jsdom 30.1.2 installed into `node_modules` only: four failed
  the same way (PicturesStrip, ArtPage, FamilyPage, CorkboardView), 104.6 s,
  environment 36 percent. The tree stayed clean; `npm ci` put the nine back.
- `npx vitest run --coverage --maxWorkers=8`: 982 passed in 86 files,
  76.6 s, coverage 97.74 / 92.33 / 97.69 / 98.79 (branches were 92.37 on
  `3e4df4f`; the gate is 85), no test over a second.
- Release notes: React 19.3.1 has one entry, the Server Components transport
  (#37845); Vitest 5.0.4 and 5.0.5 are fixes with nothing on pools, timeouts
  or jsdom.
- `npm run e2e` (the build in 10.8 s, then 122 journeys on fourteen
  workers): 38 passed, 80 failed, 4 skipped, 18.4 minutes. The failures were
  timeouts and twenty "browserContext.close: Target page, context or browser
  has been closed"; the eight phone page checks of `a11y.spec.ts` hit their
  90 s budget in set-up before axe ran; no violation list was printed
  anywhere in the run. Then `npx playwright test --workers=4` against the
  same build: 118 passed, 4 skipped by design (phone-only and desktop-only
  journeys), 0 failed, 3.0 minutes, with the two desktop corkboard drag
  journeys (`editor.spec.ts:808`, `:903`) and every axe check (axe 4.14
  through @axe-core/playwright 4.14, colour contrast included) among the
  passes.
- Memory after the runs: 6.9 GB free, no Node or Chromium process left
  behind.

## Not verified

- The suite at full width on a quiet machine, which would say whether the
  one-second wait is simply too short for 27 workers here, or only when
  memory is tight.
- jsdom 30.1.3's changelog (both GitHub paths answered 404); the version is
  cleared by the baseline run, not by its notes.
- Firefox and WebKit on Playwright 1.64.1 in Docker (whether
  `mcr.microsoft.com/playwright:v1.64.1-noble` exists was not checked;
  `tools/browsers/run.mjs` reads the version from the installed package).
- CI's own result for PR #28 and for the notes pushed tonight (the Actions
  tab).
- The live site after PR #27, beyond the bundle name and health check the
  other session read.

## Open / next

1. Rick: merge `dev` into `main` when he wants the nine updates live (no
   migration; `dev` is three commits ahead: `d44494a`, `86f11be`, the notes
   commit of this file).
2. Rick's call: give the unit tests more room on this PC, either Testing
   Library's `asyncUtilTimeout` in `src/test/setup.ts` (one second today) or
   a `maxWorkers` in `vite.config.ts`, or leave it and rerun on fewer
   workers when memory is tight.
3. From before: the live Characters page signed in; Neon's compute hours
   around 2026-10-25 (needs Rick's words); ESLint 10 and the other majors
   one at a time, by hand; Firefox on a real desktop; pictures out of
   Postgres near 0.5 GB.
