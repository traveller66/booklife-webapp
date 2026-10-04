# 2026-10-04 · Characters, step 13a: the profiles

**Where it started:** "continue booklife". The notes said step 13a was next
and already agreed in shape; the plan (backend, frontend, verification,
notes; `/characters` as a way in; names not unique within a story) was
presented and Rick said "go".

## Done

- Build log **step 13a** has the whole list and the diagram. Headlines: no
  migration; `features/feature-error.ts` (the shared error base) and
  `features/characters/` (schemas, repository, service, errors, README);
  `GET/POST /api/stories/:id/characters` and
  `GET/PATCH/DELETE /api/characters/:id`; `lib/characters.ts`; the cast
  section on the story page; the profile page at
  `/stories/:id/characters/:characterId`; `/characters` as the way in; the
  characters tool marked live; three browser journeys; `.claude/launch.json`
  gained a `backend` entry.
- One commit on `dev`, pushed. `main` untouched by decision.

## Decided

Three entries in `../architecture/decision-log.md`, dated 2026-10-04: one
error base for every feature; the database checks a nested row's parent (the
composite FK, not a query before every write); `/characters` is a way in and
a profile's address names its story.

## Verified

- Backend `npm run check` green: 251 tests (30 files), statements and lines
  100 %, branches 98.6 %, functions 100 %; the 11 new integration tests ran
  against the Docker Postgres 17 with `TEST_DATABASE_URL` set (injection
  strings, a stranger's story and character, the cascade).
- Every route exercised live with curl against the running `next dev`; the
  exact list is in the build log (201 with Location, 400 with three named
  issues, 403, 415, 404 for unknown and malformed ids and an unknown story,
  204 then 404, the cascade, the security headers on a 404).
- Frontend `npm run check` green: 166 tests (26 files), statements 97.9 %,
  branches 91.4 %, functions 98.8 %, lines 99.5 %. Root `npm run check` and
  `prettier --check .` green.
- In Claude's browser pane against the two dev servers (already running from
  an earlier session) and the real database: the way in with an empty shelf;
  a story created; its cast loaded (200), Wren added (201, name trimmed),
  the profile opened, traits and arc saved (PATCH 200) and kept across a
  reload, the delete dialog cancelled then confirmed (204), back on the
  story with an empty cast; no console errors; zero horizontal overflow at
  375 px on all three surfaces. The test story was deleted afterwards.
- `npm run e2e`: 42 passed, 2 skipped by design, 49 s (phone and desktop),
  including the three new journeys in `e2e/characters.spec.ts`. Two older
  journeys needed a line each (the stories flow answers the cast request;
  the Workshop drop-down expects "Whose story?"). One pre-existing flake
  surfaced and was fixed: the stories accessibility journey ran axe while
  "On the shelf" was still fading from primary to secondary (`.btn` fades
  its background over 160 ms), so axe sometimes measured blue text on a
  still-blue button. The journey now waits for the background to settle.
  Step 12's run had passed on timing alone.

## Not verified

- Firefox and Safari.
- ~~`next build` with the new routes.~~ CI's backend job ran it: green.
- The live site: unchanged on purpose (`main` is still phase 1).
- ~~CI for this push.~~ Seen in Rick's screenshot: run #17 for `2aa4097`,
  all seven jobs green in 3 m 24 s (browser journeys 3 m 20 s, backend
  1 m 22 s, frontend 1 m 21 s).

## Open / next

1. ~~Watch CI for this push.~~ Green: run #17.
2. **Step 13b, the relationship map.** Migration V3 `character_relationships`:
   one row per pair, read from both sides, kinds as a CHECK list (family,
   friend, ally, rival, enemy, lover, mentor, colleague, other) plus a
   free-text note, both characters in the same story and account, no
   self-relation. Routes under a story; a "Relationships" section on the
   profile and a map on the story page. Plan it and get approval first.
3. Go-live (steps 18–20) whenever Rick wants the tools usable on the live
   site; then merge `dev` into `main`.
4. Dependabot's three red PRs, still open from phase 1.
5. Small things seen: the browser's network panel marks the 204 from a
   DELETE as `net::ERR_ABORTED` after the page navigates away (no body to
   read; harmless, the row is gone). React StrictMode in dev sends each
   page's first GET twice; production does not.
