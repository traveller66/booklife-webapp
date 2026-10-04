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
- CI for this push: not yet seen when this summary was written.

## Open / next

1. Watch CI for this push.
2. **Dependabot** (Rick asked during this session which PRs matter). Open:
   `actions/upload-artifact` 4 → 7 (#4, green: merge it) and
   `gitleaks/gitleaks-action` 2 → 3 (#1, red in the "Secrets and code
   scanning" job after 7 s). The v3 release changes only the Node runtime
   (20 → 24; "no changes to inputs, outputs, or behavior"), so the bump is
   wanted (Node 20 actions stop running on GitHub in September 2026), and
   the red job is not caused by it: the phase 1 permission fix is on `main`
   and `dev` and predates the PR. Rick pasted the job log: on the
   `pull_request` run gitleaks calls `GET /repos/…/pulls/1/commits` and gets
   403 "Resource not accessible by integration" (the API says it wants
   `pull_requests=read`, which the workflow grants). That is GitHub's rule
   for runs triggered by Dependabot: their token is read-only regardless of
   `permissions:`, and in practice cannot list a PR's commits. Proposed
   one-line fix in `ci.yml`: skip the gitleaks step when the actor is
   `dependabot[bot]` on a pull request (every push to `dev` and `main`
   still scans the whole history, so nothing a bump could add goes
   unscanned). Not changed yet; Rick's call.
   Two closed npm PRs (#2, #3) were the grouped majors that cannot install;
   closing them was right. #5 (`eslint-plugin-react-refresh` 0.4 → 0.5) was
   merged by Rick, into `main`, because Dependabot targets the default
   branch: **`main` is now ahead of `dev` by that commit.** Proposed:
   `target-branch: dev` in `dependabot.yml`, and `git merge main` into
   `dev` once to pick the bump up.
3. **Step 14, Worldbuilding** (worlds and entries by kind, nested), or
   go-live (steps 18–20) whenever Rick wants the tools usable on the live
   site; then merge `dev` into `main`.
4. Small things seen: the browser pane's console kept showing one stale
   "404" line from an earlier page (the GitHub visit) across navigations; no
   request in this app's network log was a 404. The `net::ERR_ABORTED` mark
   on a 204 DELETE is the same harmless devtools artefact as in 13a.
