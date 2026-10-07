# 2026-10-06 · Step 29: a scene's status (V11) and a chapter read as one

**Where it started:** Rick had restarted mid-session ("save, restarting…").
Step 28 was live (PR #16, with `f59429e`'s journeys still only on `dev`), and
step 29, "the 2 changes that need a db change", was half-built on the branch
`wip/step-29-status` (`8ad4c15`: V11 and the backend done, the frontend
begun). He said "continue", was shown the plan, and answered "go ahead when
ready", then "apply migration V11 to Neon" and "no go ahead" (no, he would
not do any step himself).

## Done

- **V11 on Neon** at 02:23 UTC on 2026-10-07 (Chicago's evening of the 6th),
  on Rick's words, through a Flyway runner rebuilt in the session scratchpad
  (`neon.cjs`: the direct string from `backend/.env.neon.local` handed to the
  `flyway/flyway:11` container as environment variables, the host and
  password scrubbed from its output). `info` before: 1 to 10 Success, 11
  Pending. Checked first that the live code names its columns in every
  scene query, so the new nullable column could not upset it.
- **29a, the status stamp** (`04b7048`): the stamp at the foot of a
  corkboard card, one ink per status, read as "Status: First Draft"; the
  tests the WIP commit lacked (the frontend already typechecked, despite the
  WIP note).
- **29b, a chapter read as one** (`052e81a`): `/stories/:id/chapters/:chapterId`,
  the shared `useSceneAutosave` hook, "Read as one" on the manuscript's
  chapter card, a book icon on the binder's chapter row, the rail counting
  it as the Manuscript.
- A fix to the first editor journey, which counted a chapter card's links
  and now meets "Read as one" among them; the notes (build log step 29 and
  step 14's diagram, decision log, overview, Scrivener notes, the end-to-end
  checklist, this file). Committed together after the two steps.

## Decided

- Five fixed statuses in a CHECK, not the writer's own; the stamp on the
  cards only. A chapter as one page of separate boxes, not one text; no new
  backend route. Both in the decision log (2026-10-06).
- The writing page's autosave became a hook, and in doing so a latent gap
  closed: words typed while a slow save was away now save when it returns
  (build log 29b).

## Verified

- Frontend `npm run check`: 939 tests (85 files), coverage 97.7 / 92.34 /
  97.68 / 98.79. The slow-save test was shown to fail with the fix taken
  out, then passed with it back.
- Backend `npm run check` with the Docker Postgres at V11: 1095 tests (108
  files), none skipped, coverage 99.95 / 99.43 / 100 / 100.
- Browser journeys in Chromium: the editor's 18 before 29b (17 passed, 1
  skipped by design); the new chapter journey and the axe journey with the
  chapter page and the amber stamp, phone and desktop. Two full runs after
  29b: the first failed the first editor journey on both sizes (its link
  count; fixed, then passed alone) and Art Grab's picture journey on a phone
  (a 5 s wait under load; passed alone, untouched by this step); the second,
  on the fixed journeys, 109 passed, 4 skipped, 1 failed: the relationship
  map on a desktop, which passed alone. No journey failed twice.
- **Firefox and Safari's engine** (Docker, `mcr.microsoft.com/playwright:v1.63.0-noble`;
  projects Firefox desktop, Safari desktop, iPhone 14): 147 passed, 17
  failed, 7 skipped. Step 29's journeys passed in all three, apart from
  the editor's axe journey on the iPhone, which stopped at the beat
  sheet; rerun with every page measured, the chapter page and every other
  page overflowed by 0, the beat sheet by 206 px once "Catalyst" is
  opened. The 17, none from step 29:
  - the test harness, not the site: clipboard permissions Firefox and
    WebKit do not know (the Family invite, 3), the CDP touch session only
    Chromium has (the finger drag, 1), a picture preview's `blob:` address
    counted as leaving the site (Art Grab, WebKit 2), the stand-in
    thumbnails Firefox calls "corrupt or truncated" (Art Grab, 1);
  - to look into: the beat sheet's explanation running 206 px off an
    iPhone (1); a story deleted in Safari that stays on its page, or whose
    button never takes the click (2); the corkboard's autoscroll not
    moving in Firefox or WebKit (3); Tesni's journey timing out waiting
    for her (3); Art Grab's preview not shown in Firefox (1).
  The run before the restart was lost with its container; this one
  wrote its log to the scratchpad.
- Full-page screenshots looked at: the corkboard with all five stamps
  (desktop), the chapter page (phone and desktop; the second pair after the
  textarea fix below), the manuscript's chapter cards. The first chapter
  shots showed the global `textarea.input` style (9rem, a resize grip, the
  sans font) beating the page's own; fixed before committing.
- Neon: `migrate` (0.29 s), `validate`, live `/api/health` at
  `schemaVersion` 11.

## Not verified

- Anything live: step 29 is on `dev` once this session merges the branch,
  waiting for Rick's PR to `main`. Signed in on the live site: a status set
  and its stamp seen; a chapter read as one and typed in.
- Rick's own dev servers were not running; everything was seen in the
  journeys' production build with a stand-in API.
- A chapter of many long scenes (one request per scene, every box sized on
  each keystroke in it).
- Two scenes saving in the same instant (the tree's count could lag one
  save behind).
- The last session's checks that never reached its notes: a finger's drag
  on a phone and the corkboard's autoscroll (journeys in `f59429e`, passed
  here in every run) and a 300-scene book (that session saw 2 long tasks,
  the worst 104 ms, and 2.5 s to open; not repeated here).

## Open / next

1. **Merge `dev` into `main`** (Rick, a PR): `f59429e` and step 29. V11 is
   already on Neon, so the order is safe.
2. On the live site, signed in: stamp a scene, read a chapter as one, type
   in two scenes, reload.
3. **Firefox and Safari** (a step of its own if Rick wants it): the five
   "to look into" items above, starting with a story deleted in Safari
   and the beat sheet on an iPhone; and the journeys taught to skip what
   only Chromium has (clipboard grants, CDP) and to allow a `blob:` preview.
4. From before: download a story both ways and open the files (step 27);
   the corkboard with a real finger on a real phone (step 28).
5. **Maybe:** a year's `immutable` cache for `/assets/*` (build log 26c); a
   .docx download; the stamp in the binder; the whole book as one page.
