# 2026-10-05 · Phase 2, step 15: Worldbuilding; the eyebrow in the mist

**Where it started:** "continue booklife". The go-live notes left step 15
(Worldbuilding) next. The plan (15a the migration and the API, 15b the
pages, 15c live and the notes, with five decisions Rick could overrule) was
presented; Rick said "go", and later "go ahead and continue through all of
15". Mid-session he sent a screenshot of the live home page asking for the
mist behind "A writer's workshop" to be fixed, then "and then continue with
next on the list".

## Done

- **15a** (`2ee3fee`): migration V6 reshapes `world_entries` (a parent in
  the same world by a composite key; a trigger that refuses loops, locking
  the world's row against crossing moves; the kinds without `scene` and with
  faction, creature, object, language; clearer constraint names). The
  `worlds` and `world-entries` features and their four route files. Schema
  tests for V6, including a two-connection race.
- **The mist** (`16c3f6d`): the haze reaches further left and up, sits a
  little higher, holds bright further out; an eyebrow in it is blue-700
  with its own halo. Build log 21c.
- **15b** (`8a7ac89`): Worldbuilding as a live tool (globe icon; home page
  says seven tools); `/worlds`, `/worlds/:id` (form, entries as a tree with
  a filter by kind, add an entry anywhere, stories set here),
  `/worlds/:id/entries/:entryId` (path, move, what is inside, delete); The
  World on a story's overview; `lib/world-tree.ts`; tests, fakes, journeys.
- **15c**: V6 on Neon; `dev` merged to `main` (`146520a`, after Rick's own
  PR #9 had merged 15a); a live round trip; these notes. Build log step 15
  (and the system map, which still called the hosted pieces "future"), the
  overview, the process checklist (15 ticked), the guides' schema version
  (now 6), the features README, two decision-log entries.

## Decided

See `../architecture/decision-log.md` (2026-10-05): worlds belong to the
writer and the tree's rules live in the database (the kinds, the loop
trigger and its lock, what each delete does, what was left out); the mist
reaches left of the text and an eyebrow in it is darker. Also, smaller:
the add-entry form keeps the kind and the place after an add, so several
towns can go into one region in a row; the entry link's text has spaces
between its parts so a screen reader hears "Gont Place", not "GontPlace".

## Verified

- Backend check with `TEST_DATABASE_URL`: 705 tests (74 files), branches
  99.4 %, the rest 100 %. Schema test at version 6 (33), 7 worlds and 9
  world-entries repository tests against the Docker Postgres 17. The race
  test fails with the lock removed from the function (tried, then the real
  function put back and checked).
- Frontend check: 489 tests (54 files), statements 97.5 %, branches 91.1 %.
  `npm run e2e`: 62 passed, 2 skipped, in one run, with three new
  worldbuilding journeys on a phone and a desktop.
- Browser pane, local: the worlds pages with a test world (deleted after);
  the home page's eyebrow inside the haze at 1024 and 1440 wide and on a
  phone, no sideways scroll.
- Neon: read-only check first (version 5, no worlds, no entries), then V6
  applied, constraints and trigger seen. Live API `schemaVersion` 6; the
  pages live 40 s after the push; a script through the site's address made,
  nested, refused (loop, foreign parent, the old kind), counted, lifted and
  deleted its own test worlds; none left. The live `/worlds` read in the
  pane.

## Not verified

- CI on `2ee3fee`, `8a7ac89`, the notes commit and `main`'s merges.
- The live pages and the live mist by eye: the browser pane was hidden for
  the live checks, so only the page text was read.
- Render waking from sleep (still not caught asleep: the shelf answered in
  140 ms at the start of this session).
- Firefox, Safari, a real phone; a world with hundreds of entries.

## Open / next

1. Look at the live home page and a world's page in a wide window and on a
   phone (the mist, the tree's guide line, the Inside choices).
2. Dependabot #1 (`gitleaks-action` 2 → 3) was closed without merging; CI
   still uses v2. Fine as it is; a later Dependabot will ask again.
3. For a step that adds a migration: V6 reached `main` before Neon this
   time, because a PR merge on GitHub raced the Neon step. The order that
   keeps the rule is: Neon first (Claude can run it once Rick has said go;
   Claude Code asks for permission the first time), then any merge.
4. Next on the list: **step 16, Goals**, or sign-in (parked, plan in the
   go-live summary). Worldbuilding's own later steps if wanted: maps as
   pictures (with Art Grab), links between entries, a scene's "Where"
   pointing at a place.

## Proposed at the end, not yet approved: step 16, Goals

Presented to Rick at the end of the session; he asked to save for a new
session before saying "go". Start the next session from this.

- **16a:** migration V7 (Neon first) records words written per day as each
  scene saves: the scenes service adds the save's positive word delta to a
  per-account, per-day row (an upsert). The account gains a daily and a
  weekly word target and the writer's timezone (taken from the browser).
  Goals API: read today, the week, the streak and the last 30 days; set the
  targets. Tests at every layer, as always.
- **16b:** the Goals page at `/goals` (replacing the placeholder): today
  against the daily target, the week against the weekly one, the streak
  (days in a row the daily target was met), and a 30-day bar chart in plain
  SVG, no chart library. Journeys on a phone and a desktop.
- **16c:** live, a scripted round trip with its own rows, notes.
- **Decisions he can overrule:** only words added count (deleting words
  does not undo a day); goals belong to the writer, not to each story; a
  day is the writer's own local day; history starts the day it ships (no
  backfill from existing scenes).
