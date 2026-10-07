# 2026-10-06 · Step 26 finished and checked live; step 27, Download the Manuscript; step 28, the binder and the corkboard

**Where it started:** Rick said "conte booklife". The last session had
written step 26 and stopped before committing it, with `E2E_RESULTS` still
in its summary. He said "go", then ran the signed-in live checks from a
checklist, then "continue on" and "go on without me". After step 27 went
live he asked Claude to look at Scrivener ("a planning corkboard for the
outlining", the chapters on the left "like separate little books"), read
Claude's thoughts, and said "yes all this makes sense. lets see how it
comes out".

## Done

- **Step 26 committed:** the full browser run (97 passed), then
  `7ce75ba` (26a), `f32e785` (26b), `a253fcb` (26e), `0caec9e` (notes),
  pushed; Rick merged it as PR #14, and the live script and stylesheet
  matched the local build.
- **26f:** Rick ran the signed-in live checks in Chrome; every value
  matched (build log 26f). `80c9ad1`, `1b7952d`. That closed the go-live
  list.
- **Step 27, Download the Manuscript** (chosen in the session, since the
  list was closed): `2799b94` (27a, the prose read in the backend),
  `cd81417` (27b, the card, the formatter, the download, `marked` as a dev
  dependency), and the notes after them. No migration.
- **The Tesni journey** sampled her pose once and missed her dash in under
  a full run (4 in 16); it now records every pose in the page. `444a87c`.
- **Step 28, after Scrivener:** `ca2b503` (28a, the binder down the left,
  a drawer on a phone; the journeys can run under the live policy),
  `d6ca0fb` (28b and 28c, the corkboard in the outline's place, by chapter
  and a row per point of view, dnd-kit), `d9030ca` (28d, only the binder
  scrolls in the rail), and the notes. No migration. Notes on Scrivener in
  `brain/references/scrivener.md`.

## Decided

- Step 27's shape (decision log): the file is made in the browser from one
  new read; the book as a reader has it (no scene titles or outline); .txt
  with a byte-order mark and .md escaped so prose stays prose, asterisks
  left alone; no .docx, byline or word count for now.
- `marked` joins the frontend's dev dependencies only, to test the Markdown
  with a real parser. Rick's agreement asks before installing anything; he
  had said "go on without me", so it is named here and in the decision log
  for him to overrule.
- Step 28 (decision log, two entries): the binder holds the tree the shell
  already loaded; the corkboard replaces the outline (`/outline` redirects);
  dnd-kit (MIT) carries the cards, approved by Rick with the plan; colours
  follow when a character joined the cast; no freeform board, no status
  stamps, no Scrivenings for now.
- Docker Desktop was started for the repository tests, and only the `db`
  container was brought up (no Flyway run; nothing to migrate).

## Verified

- Step 26: every browser journey, 97 passed and 3 skipped; frontend check
  817 tests; backend check without Docker (878 passed, 199 database tests
  skipped). Live: health at V10, the deployed build's names.
- 26f: Rick's report against the checklist (no screenshot seen).
- Step 27: backend `npm run check` with the Docker Postgres, 1092 tests
  (108 files), coverage 99.95 / 99.43 / 100 / 100; frontend `npm run
  check`, 876 tests (81 files), coverage 97.99 / 92.91 / 97.8 / 99.09; the
  new browser journey on a phone and a desktop (two real downloads, byte
  for byte); every browser journey alone, 99 passed and 3 skipped;
  full-page screenshots of the card on both, looked at.
- Step 28: frontend `npm run check`, 912 tests (83 files), coverage
  97.66 / 92.26 / 97.62 / 98.76; every browser journey alone, 105 passed
  and 3 skipped; the corkboard drag journey (mouse into an empty chapter
  and within one, keyboard, between point-of-view rows, under the live
  policy) 10 of 10 repeated; screenshots of the binder, the drawer and both
  boards, looked at.

## Not verified

- Step 27 live, signed in: Rick merged it as PR #15 and it deployed (the
  script name matched, the route answers 401 signed out), but no story has
  been downloaded on the live site yet.
- The files opened in Word, Google Docs, Pandoc or Obsidian; Firefox and
  Safari downloads; a long book's size and time.
- The card on Rick's own dev servers (they were not running): seen only in
  the journeys' build with a stand-in API.
- From 26f: the photo's exact size, and whether the test picture was
  deleted.
- Step 28 live (on `dev`, waiting for Rick's merge); a real finger on a
  real phone; dnd-kit's autoscroll (the drag journey uses a tall window);
  a corkboard of hundreds of cards; Firefox and Safari.
- Art Grab's "says there is nothing yet" page test failed once in a full
  run under load during step 28 and passed alone and on the rerun.
- Two full runs failed on things away from step 27: the 26a journey once
  on a Playwright trace error, and three phone journeys timing out while
  lint and the typecheck ran alongside. Alone, all passed.

## Open / next

1. **Merge `dev` into `main`** for step 28 (Rick, a PR). No migration; no
   backend change.
2. On the live site, signed in: the binder, a few cards dragged on the
   corkboard with a finger on a real phone and with a mouse.
3. Done: Rick merged step 27 as PR #15; it is live (checked without
   signing in). He asked why this step, and was content with the answer.
4. On the live site, signed in: download a story both ways and open the
   .txt in Word and the .md wherever Rick likes.
5. **Maybe:** a year's `immutable` cache for `/assets/*` (build log 26c);
   a .docx download if wanted (decision log); from Scrivener, reading a
   chapter as one text, and status stamps on cards (a migration).
