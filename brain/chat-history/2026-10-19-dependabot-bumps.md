# 2026-10-19 · Dependabot's Three Bumps

**Where it started:** a side session started by the day's BookLife session,
with the three Dependabot branches of 2026-10-14 as its task. The plan went
to Rick as five numbered steps; he took the push, said "go", and then merged
two of the three pull requests on GitHub himself while the checks ran here.

## Done

- **Tools, Prettier 3.9.9 to 3.9.10:** merged here without committing,
  `npm ci`, `prettier --check .` unchanged, full `npm run check` green (it
  doubled as the baseline). Committed as `817f687`, then dropped for Rick's
  GitHub merge of PR #21 (`02d1321`), the same tree.
- **Backend, Next 16.3.8 to 16.4.0, @types/node 24.19.2, typescript-eslint
  8.71.1:** `next build` (Turbopack, 4.8 s), full check green. Committed as
  `3c8fbbb`, then dropped for Rick's merge of PR #22 (`8e330c1`), the same
  tree. Rick then merged `dev` into `main` as PR #24 (`03bc779`), so both
  bumps are live.
- **This checkout lined up with Rick's `dev`:** the no-commit frontend
  merge aborted, `git reset --hard origin/dev` once `git diff --stat`
  between the local merges and `origin/dev` came back empty, the frontend
  branch merged again.
- **Frontend, Playwright 1.64, Vite 7.3.7, axe-core 4.14, jsdom 30.1.2,
  @types/node, typescript-eslint:** one test failed, the Jot dialog's axe
  check while open ("button-name: Buttons must have discernible text").
  Fixed first, in its own commit `b52905e`: `aria-label` on the three
  icon-only close buttons (Jot, the menu sheet, the binder's drawer), the
  icons decorative, a note in `Icon.tsx`; an axe check with the menu sheet
  open and with the binder open as a drawer; jsdom's canvas `getContext()`
  stubbed to answer null quietly. Then the bump merged as `3e4df4f`.
- **Chromium 156 for Playwright 1.64** installed (118 MB); the 1.63 build
  went with it.
- **Notes:** this file, the summary's entry and state block, the build log's
  "Dependabot's 2026-10-14 bumps" subsection, a decision-log entry on naming
  icon-only buttons, the end-to-end status paragraph, the memory.

## Decided

- Merges, not cherry-picks, so GitHub records the pull requests as merged;
  each with `--no-commit` and committed only on a green check. Rick's own
  GitHub merges made the first two moot: same content, his commits kept.
- The axe finding was fixed in the app, not worked around in the test: a
  button whose only content is a titled SVG is now named on the button
  (decision log). Where jsdom's lack of layout makes a rule meaningless
  (`landmark-unique`, with the binder's rail and drawer both "in view"),
  that one test leaves the rule out, as every test leaves colour contrast
  out, with the reason beside it.
- The fix commit comes before the bump's merge commit, so the merge stays a
  pure bump.
- The Firefox and WebKit Docker run was skipped: no journey changed, and
  `tools/browsers/run.mjs` reads the Playwright version from the installed
  package, so no tag needed raising; `mcr.microsoft.com/playwright:v1.64.0-noble`
  exists (`docker manifest inspect`).
- `dev` was not pushed from here: Rick took the push in the plan. A push
  attempted on his "go ahead and push" was refused, because his GitHub
  merges had moved `dev` already; that is how they came to light.

## Verified

- Prettier 3.9.10: `prettier --check .` over the whole repo, unchanged.
- Each bump: `npm run check` of both apps with `TEST_DATABASE_URL` at the
  Docker Postgres (V13): frontend 980 tests, then 982 with the two new
  checks, coverage 97.74 / 92.37 / 97.69 / 98.79; backend 1150 tests,
  99.95 / 99.35 / 100 / 100. The backend's `next build` on 16.4.0.
- The cause of the frontend failure: the real `JotButton.test.tsx` run with
  axe-core 4.13.0 aliased in (a scratch Vitest config over the frontend's,
  with a junction to its `node_modules`) under jsdom 30.1.2 passes 7 of 7;
  with 4.14.0 it fails. The canvas log lines come from axe 4.14's
  `_isIconLigature` (the `label-content-name-mismatch` rule it now enables
  by default), 46 per run, 0 after the stub; jsdom's own `getContext()`
  returns null after logging, so the stub changes nothing else.
- The fixed component tests under both axe versions: AppShell, Binder and
  JotButton pass with 4.14.0 installed (57 tests with the page checks) and
  with 4.13.0 aliased (34 tests).
- The Chromium journeys on Playwright 1.64 and Chromium 156: 122 tests, 116
  passed, 4 skipped by design, 2 failed under fourteen workers (the desktop
  corkboard drag journey at `editor.spec.ts:808`, whose heading did not
  appear within 5 s, and the autoscroll drag at `:903`); both passed rerun
  alone, 20.8 s.
- The live API after Rick's merge to `main`: `/api/health` 200 with
  `"database": {"status": "not asked"}` and every security header (CSP,
  HSTS, nosniff, frame DENY, referrer, permissions policy).
- `git diff --stat` between the local tools and backend merges and
  `origin/dev`: empty.

## Not verified

- The Firefox and WebKit journeys on Playwright 1.64 (the Docker run, about
  13 minutes); and the Chromium journeys on a quiet machine with every
  worker, which would show whether the two drag journeys still need load to
  fail.
- CI's own result for the push of `dev` (Rick pushes; the Actions tab has
  it). The fix commit `b52905e` was checked with the bumped packages
  installed, not with the lock it sits on (axe 4.13), where the aliased run
  of the three component files stands in.
- Whether GitHub removes the three Dependabot branches by itself once their
  pull requests show as merged (`git fetch --prune` still listed all three
  after #21 and #22 were merged).
- The live site on Next 16.4 beyond the health check: nothing was clicked
  through.
- npm now warns that ESLint 9.39.5 is no longer supported; ESLint 10 is a
  major, for a session of its own.

## Open / next

1. Rick: `git push origin dev` (three commits: `b52905e`, `3e4df4f`, the
   notes). PR #23 then shows merged; delete the Dependabot branches if
   GitHub has not.
2. Rick: merge `dev` into `main` when he wants the close-button names and
   the frontend toolchain live (no migration involved).
3. From the last session: the live Characters page signed in; Neon's compute
   hours around 2026-10-25 (needs Rick's words).
4. ESLint 10 and the other majors, one at a time, by hand (`npm outdated`
   in each folder lists them).
5. From before: Firefox on Rick's desktop; pictures out of Postgres near
   0.5 GB.
