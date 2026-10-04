# 2026-10-04 · Characters, step 13b: the relationship map

**Where it started:** "continue", straight after 13a was seen green on
GitHub (run #17). The plan (migration V3, backend, frontend with the map as
plain SVG, verification, notes; ties made on a profile, symmetric kinds) was
presented and Rick said "go".

## Done

- Build log **step 13b** has the whole list and the diagram. Headlines:
  migration V3 `character_relationships` (one row per pair in canonical
  order, nine kinds, a note, both characters referenced together with the
  story and the account); `features/relationships/`;
  `GET/POST /api/stories/:id/relationships` and
  `GET/PATCH/DELETE /api/relationships/:id`; `lib/relationships.ts` and the
  pure `lib/relationship-map.ts`; the map under the cast on the story page;
  the ties section on a profile; two browser journeys.
- Rick committed the code himself while the verification was finishing
  (`29fca4e`, "changes to characters mapping and my stories", pushed); the
  notes, a Prettier fix in the repository file and a timing fix in
  `CharacterPage.test.tsx` followed in a second commit. `main` untouched by
  decision.

## Decided

Three entries in `../architecture/decision-log.md`, dated 2026-10-04: the
relationship's rules live in V3, not in code; ties are made on a profile and
the map only shows; the map is plain SVG from a pure layout.

## Verified

- Backend `npm run check` green: 316 tests (36 files), statements and lines
  100 %, branches 98.9 %, functions 100 %; with `TEST_DATABASE_URL` set the
  schema test proved every V3 constraint (18 tests) and the 11 new
  repository integration tests ran against the Docker Postgres 17.
- V3 applied with `npm run db:migrate`; `flyway info` lists 1, 2, 3 Success;
  `/api/health` reports schema version 3.
- Every route exercised live with curl; the exact list is in the build log
  (the same pair reversed, a self-pair, a character from another story and
  a patch to the pair all refused with the right words).
- Frontend `npm run check` green: 194 tests (30 files), statements 97.8 %,
  branches 89.9 %, functions 98.7 %, lines 99.3 %. Root `npm run check` and
  `prettier --check .` green.
- In Claude's browser pane against the two dev servers and the real
  database: a tie added from Wren's profile (POST 201), the map drawn on the
  story page (two nodes, one line, "Rival" at the midpoint, the tie in
  words), the same tie seen from Ash's side, its kind changed (PATCH 200)
  and removed (DELETE 204); zero horizontal overflow at 375 px with the map
  drawn. The test story was deleted afterwards.
- `npm run e2e`: 46 passed, 2 skipped by design (phone and desktop).

## Not verified

- Firefox and Safari.
- `next build` with the new routes locally (CI's backend job runs it).
- The live site: unchanged on purpose (`main` is still phase 1).
- The drawing with a large cast (labels will overlap past a dozen names).
- CI for the four pushes since 13a was seen green: 29fca4e (the 13b code),
  1101b11 (notes and two fixes), a6f9fd5 (main merged into dev), 490ebfa
  (the CI and Dependabot change). None seen when this summary was written;
  the next session looks at them first.

## Open / next

1. Watch CI for the four pushes above, 490ebfa in particular (it changes
   the workflow itself).
2. ~~**Dependabot.**~~ Settled at the end of the session, on Rick's "fix":
   the gitleaks step now skips pull requests opened by Dependabot (their
   read-only token cannot list the PR's commits, which is why #1 was red
   whatever `permissions:` said), `dependabot.yml` targets `dev`, and
   `main` (one Dependabot bump ahead after #5) was merged into `dev`.
   Still to do on GitHub: merge #4 (`actions/upload-artifact` 4 → 7,
   green) and #1 (`gitleaks/gitleaks-action` 2 → 3) once Dependabot has
   rebased it onto the new workflow (comment `@dependabot rebase` on it,
   or close it and let Monday's run reopen it against `dev`). The two
   closed npm PRs were the grouped majors that cannot install; closing
   them was right.
3. **Step 14, Worldbuilding** (worlds and entries by kind, nested), or
   go-live (steps 18–20) whenever Rick wants the tools usable on the live
   site; then merge `dev` into `main`.
4. Small things seen: the browser pane's console kept showing one stale
   "404" line from an earlier page (the GitHub visit) across navigations; no
   request in this app's network log was a 404. The `net::ERR_ABORTED` mark
   on a 204 DELETE is the same harmless devtools artefact as in 13a.
