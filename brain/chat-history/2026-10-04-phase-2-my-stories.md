# 2026-10-04 · Phase 2 begins: My Stories (step 12)

**Where it started:** "start new session for continuing booklife phase 2".
The plan for step 12 was presented in six sub-steps (12a–12f) with three
questions; Rick said "looks good", so the recommendations stood: hard
delete included behind a confirmation, `main` kept at phase 1 until the
backend is hosted, Docker started by Rick. A usage limit cut the first
session short mid-12d (a note was left and is now folded into this file);
"push changes" the next day finished it.

## Done

- Build log **step 12** has the whole list and the diagrams. Headlines:
  migration V2 (`archived_at`); the first feature folder
  `backend/src/server/features/stories/`; `auth/current-account.ts`; the
  five routes with `write-guards.ts`, `feature-errors.ts` and `noContent()`;
  the website's first network call through `frontend/src/lib/api.ts`; the
  shelf (`/stories`) and story (`/stories/:id`) pages; the phase 1
  "no network calls" test retired and replaced; four browser journeys.
- One commit on `dev`, pushed. `main` untouched by decision.

## Decided

Six entries in `../architecture/decision-log.md`, dated 2026-10-04:
`archived_at` not a status; the account is one function; COALESCE partial
updates, never assembled SQL; one door to the network and "not JSON means
no backend"; journeys fake the API in the browser so CI stays as it is;
`main` waits for the hosted backend.

## Verified

- Backend: `npm run check` green, 178 tests, all coverage measures ≥ 97 %;
  26 integration tests against the Docker Postgres 17 (`TEST_DATABASE_URL`),
  injection strings included. Every route exercised live with curl (the
  exact list is in the build log).
- Frontend: `npm run check` green, 130 tests, statements 99 %, branches
  92.5 %, functions 98 %, lines 98 %. Root `npm run check` and
  `prettier --check .` green.
- In Claude's browser pane against the two dev servers and the real
  database: create → open → rename → put away → delete, every request seen
  with its status (201, 200, 200, 200, 204), no console errors, zero
  horizontal overflow at 375 px.
- `npm run e2e`: 36 passed, 2 skipped by design (phone and desktop). Two
  fixes came out of the first runs: `preview.proxy: {}` in
  `vite.config.ts` (the preview was reaching the running backend), and the
  no-backend journey allowing Chromium's one console line for the host's
  404 on `/api/stories`. Both explained in the build log.

## Not verified

- Firefox and Safari.
- `next build` with the new routes locally (CI's backend job runs it).
- The live site: unchanged on purpose (`main` is still phase 1).
- ~~CI for commit `5ba7c1e`.~~ Seen in Rick's screenshot: run #16, all
  seven jobs green in 3 m 1 s (browser journeys 2 m 57 s, backend 1 m 14 s).

## Open / next

1. ~~Watch CI for this push.~~ Green: run #16.
2. **Step 13, Characters.** Agreed with Rick on 2026-10-04 (he said "I will
   follow your advice on these decisions"): **13a** the profiles first, no
   migration (the `characters` table exists), a cast section on the story
   page and a character page at `/stories/:id/characters/:characterId`,
   routes `GET/POST /api/stories/:id/characters` and
   `GET/PATCH/DELETE /api/characters/:id`; **13b** the relationship map,
   migration V3 `character_relationships`, one row per pair read from both
   sides, kinds as a CHECK list (family, friend, ally, rival, enemy, lover,
   mentor, colleague, other) plus a free-text note, both characters in the
   same story and account, no self-relation. Copy the stories folder. Plan
   each sub-step and get approval before writing code, as always.
3. Go-live (steps 18–20) whenever Rick wants My Stories usable on the live
   site: Neon + Render + the Vercel `/api/*` rewrite; then merge `dev` into
   `main`.
4. Dependabot's three red PRs, still open from phase 1.
5. Small things seen: `/Stories` (capital S) now opens the shelf because
   React Router matches case-insensitively; harmless, noted in
   `ToolPage.test.tsx`. The "Workshop" menu still lists My Stories with
   the same icon; the tool card on the home page now says "Ready".
