# 2026-10-18 · Step 31: Characters of Their Own, and the Sketch

**Where it started:** a side session opened from Rick's New Union website
session with his words: review BookLife for anything off, pay close
attention to the character section ("its own thing where characters created
can be viewed separate from the stories"), do a security check, lose no data
in use, add a character sketch section, and allow character ideas outside a
story. Mid-session Rick added: do not push; commit locally when the checks
pass; write a summary of what, where, why and the functional impact.

## Done

- **The review** (findings in the shared notes folder outside the repo, and
  in the session summary): a character could not exist without a story;
  `/characters` was only a shelf of stories; a profile's address carried the
  story; no character could move; the profile had no place for appearance,
  voice, wants or wounds though the Workshop card promised them. Security:
  nothing needing a fix before this step; five observations noted (the
  origin check's fall-through for clients with no browser headers, the
  256 KB JSON cap against a 200 000-character scene in a three-byte script,
  `X-Forwarded-For` trusted from the proxy, the public health check's
  version numbers, an unused `Authorization` in the CORS allow-list).
- **Migration V12**: `characters.story_id` nullable, seven sketch columns
  with empty defaults, the story key named, two indexes. Applied locally;
  the one existing row unchanged.
- **Backend**: `GET/POST /api/characters`; `PATCH /api/characters/:id`
  takes `storyId` and the sketch; refusals from the scene, tie and picture
  keys translated into words; every read carries the story's title.
- **Website**: `/characters` rebuilt (sketches first, a Start a Sketch form,
  then each story's cast); a profile at `/characters/:characterId` and under
  its story, with The Sketch (seven prompts) and a Story picker.
- **Notes**: build log step 31 with the diagram, decision log, overview,
  the features README and the characters README, the command reference
  (health at 12), the end-to-end checklist, this file.
- One local commit on `dev`, not pushed.

## Decided

- A sketch is a character with no story, in the same table (decision log
  2026-10-18): no second table, no JSONB; placing it is `PATCH { storyId }`.
- The story's own keys decide whether a character may leave it; the code
  only translates the refusal.
- Deleting a story still deletes its cast (V1). Flagged for Rick: a writer
  who wants to keep someone takes them out of the story first.
- No sketch picker on the story page (one more request on every story page);
  the profile's Story picker places a sketch.

## Verified

- Backend `npm run check` against the Docker Postgres at V12: 1138 tests
  (109 files), coverage 99.95 / 99.44 / 100 / 100; the integration tests
  prove the moves and the three refusals on a real Postgres, with their
  exact messages, and the schema test proves V12's shape.
- Frontend `npm run check`: 961 tests (85 files), coverage 97.77 / 92.29 / 97.73 / 98.82; a first run failed only the router test, which lists every route and now names the new one.
- Chromium journeys: the full run 108 passed, 4 skipped by design, 6 failed, all six in the new characters spec on phone and desktop (its Story label lookup also matched Backstory, and the refused move is a 400 the browser logs); both fixed in the spec, which then passed alone, 10 of 10, on phone and desktop; the 108 others were not touched.
- V12 applied to the local database; Rick's one character row read back
  unchanged (in its story, sketch empty).

## Not verified

- **Neon does not have V12.** Nothing was pushed. Before `main` deploys
  this, V12 must be applied to Neon (as every migration so far), or every
  character request on the live site fails.
- Nothing clicked through in the browser pane against the dev servers (they
  were not running); the browser journeys stand in.
- Firefox and WebKit not run this step.

## Open / next

1. Rick reads the summary; on his word: push `dev`, apply V12 to Neon,
   merge to `main`, check health says 12 and the live `/characters` page.
2. Whether a story's deletion should spare its cast (make them sketches)
   now that characters can live without a story. A one-line migration
   (`ON DELETE SET NULL (story_id)`) if he wants it; the dialog's words
   would change too.
3. From before: Firefox on Rick's desktop; majors one at a time.


# Same session, later · Step 32: deleting a story asks about its cast

**Where it started:** Rick's follow-up, relayed by the New Union session:
"Should deleting a story keep its characters as sketches instead of
deleting them? should prompt the user to see which but shoud be an avail
option." And a standing instruction: keep a running summary document in
the repo and present it whenever he says "continue".

## Done

- Migration V13: the story key on `characters` is `ON DELETE SET NULL`;
  a deleted story keeps its cast as sketches by default.
- `DELETE /api/stories/:id?characters=keep|delete` (keep by default), one
  statement either way; the dialog asks, "keep them as sketches" checked.
- `brain/summary.md`: the running summary for Rick, newest first, with the
  state at a glance; a row in brain/README.md; a memory note so a session
  opening with "continue" presents it first.
- Build log step 32, decision log, overview, READMEs, checklist.

## Decided

- Keep is the database's default (V13), not only the dialog's: an API call
  that forgets the choice keeps the characters.
- One statement for both paths (a data-modifying CTE), no transaction
  helper added.

## Verified

- Backend: 1148 tests (109 files), coverage 99.95 / 99.44 / 100 / 100.
- Frontend: 963 tests (85 files), coverage 97.75 / 92.3 / 97.66 / 98.79.
- Chromium journeys: 113 passed, 4 skipped by design, 1 failed: the sign-in page’s 320-pixel layout journey, untouched by this step, ran out of its 30 s under load (the corkboard drag journey ran beside it); rerun alone it passed on phone and desktop (1 passed (8.6s)).

## Not verified

- Neon has neither V12 nor V13; nothing pushed.
- Not clicked through in the browser pane.

## Open / next

1. The database-usage audit Rick asked for next (compute hours, storage,
   data out on Neon's free tier): measure first, then fix.
2. Rick's go-ahead to push, migrate Neon (V12, V13) and merge.


# Same session, later still · Step 33: lighter on the database

**Where it started:** Rick's "yes" to an audit of database usage against
Neon's free tier, relayed: no keep-alive pings, debounced autosave, pruning,
lean queries, graceful behaviour when the database is away; measure first.

## Done

- Measured (build log step 33 has the table): Render's health probe ran two
  queries per hit and kept Neon awake about fifteen minutes per visit; no
  other pings; autosave debounced but re-trying a failed save every 1.5 s
  forever, keeping nothing in the browser; invites never pruned; queries
  lean and indexed; pictures in Postgres by design.
- `/api/health` cheap by default, `?database=true` for the deep check; pool
  connect timeout 15 s; `deleteSpentInvites` at sign-in; drafts in
  `localStorage` (`lib/drafts.ts`), autosave retry with backoff and no
  retry of refusals, the "Words Never Saved" notice with Restore and
  Discard, drafts forgotten on sign-out; two new journeys; every guide
  points at the deep check.

## Decided

- See the decision log (2026-10-18, lighter on the database).

## Verified

- Backend: 1150 tests (109 files), coverage 99.95 / 99.35 / 100 / 100.
- Frontend: 980 tests (86 files), coverage 97.76 / 92.33 / 97.69 / 98.79.
- Chromium journeys: 117 passed, 4 skipped by design, 1 failed (the one failure was the corkboard autoscroll drag journey on the desktop, untouched by this step and timing-bound under load; rerun alone: 2 passed (8.9s)).

## Not verified

- Neon's usage numbers before and after (access needs Rick's words).
- Nothing pushed; V12 and V13 still to go to Neon.

## Open / next

1. Rick's go-ahead to push, migrate Neon (V12, V13) and merge; then read
   Neon's compute hours a week later to see the health-check change land.
2. Pictures out of Postgres if the storage ever nears 0.5 GB.

## After the three steps

Rick: "so push everything when ready" (relayed). Checked first: CI runs on
`dev` (ci.yml); `deploy-frontend.yml` and Render deploy from `main` only;
Vercel makes a preview of any other branch, and a preview is the website
alone, talking to the live API, so nothing that needs V12 or V13 reached an
environment on the production database. Pushed `dev` (`d0b1496..0997f33`).
CI's result on `dev` cannot be read from this machine (no GitHub CLI, a
private repository): the Actions tab has it. Neon is still at V11; applying
V12 and V13 and merging to `main` were not asked for and were not done.
