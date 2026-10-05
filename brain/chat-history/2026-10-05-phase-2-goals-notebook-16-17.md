# 2026-10-05 · Phase 2, steps 16 and 17: Goals, Rhyme Helper out, the Notebook, all live

**Where it started:** "new session continue booklife". The step 16 plan
saved at the end of the worldbuilding session was presented again, with
one change (the counting in a database trigger rather than the scenes
service); Rick said "go ahead with all of it". After Goals went live:
"remove rhyme helper from the app then continue with the next thing";
the Notebook plan was presented and Rick said "go".

## Done

- **16a** (`c1b2646`): migration V7: `writing_days`, the
  `scenes_count_words` trigger that adds a save's gain in words to the
  writer's day, `accounts.time_zone` held to the names Postgres knows by
  `accounts_time_zone_known`, and the two targets. The `goals` feature
  (`GET/PATCH /api/goals`) with pure day arithmetic in `goals.days.ts`;
  `PATCH /api/account` takes `timeZone`, and the site's `AccountProvider`
  sends the browser's zone once when the account has another.
- **16b** (`6fe6093`): `/goals`: Today, This Week and Streak tiles, the
  last thirty days as a plain-SVG chart drawn at its box's width (with a
  table), the targets form, How It Counts.
- **16c** (`3dc7ac6`, `660285a`): the notes; V7 on Neon; `main` merged
  (`6e29209`, then `193433d` for the notes); live.
- **17a** (`1ba3d43`): Rhyme Helper taken out of the app: the tool, its
  placeholder page, its roadmap item, the About line, its icon. Six tools,
  twenty-two on the roadmap, both counts held by `site.test.ts`. On `dev`
  only, so the live site still shows it until the next merge.
- **17b** (`5388da6`): migration V8 `notes` with English full-text search
  (a generated, weighted `tsvector`, GIN), clean tags by a CHECK, an
  optional story that only clears the link when it goes; the `notes`
  feature and its three route files.
- **17c** (`9ebb014`): `/notebook` (capture, search in the address, tag
  chips, cards), `/notebook/:id`, Jot in the header of every page, Notes
  on This Story on the overview; Vitest's per-test timeout raised to 15 s.
- **17d:** these notes; then, on Rick's "apply migration V8 to Neon, then
  merge dev into main", V8 on Neon and `main` merged (`745148b`). The API
  went live at once; the website only with the next push to `main` (the
  notes, `7aaef6b`): Vercel never deployed `745148b`, and deployed the
  next push in about 75 seconds.

## Decided

See `../architecture/decision-log.md` (2026-10-05: Goals; Rhyme Helper out;
the Notebook). Smaller: the Goals chart shows only its baseline when
nothing is written; days are worded with fixed English names, not the
browser's locale; the Goals page reads its goals again when the site has
just told the server a new zone. In the Notebook, the less-used fields fold
away on a phone; a source is text, never a link; Jot stays open after
saving, for a second thought.

## Verified

- **Goals:** backend 765 tests then (V7 schema block with a two-connection
  race, goals and accounts repositories against the Docker Postgres 17);
  frontend 542; journeys 68 passed. Locally, a scripted scene adding 12
  words, a cut adding nothing, 5 more, a deleted story taking nothing away,
  all test rows removed after. Neon: version 6 and no `writing_days`
  before; after Flyway, version 7 with the table, columns, three triggers
  and four constraints. Live, writing no words: health at version 7, the
  goals read, the targets set and put back to none, a 0 target, an unknown
  zone (refused by Neon's trigger) and a cross-site write refused; the
  live `/goals` with no console errors; the live writer's zone set to
  `America/Chicago` by the pane's first visit.
- **Rhyme Helper out:** frontend 542 tests; journeys 68 passed; the home
  page with six cards, the About page at twenty-two, `/rhymes` not found.
- **Notebook:** backend 831 tests (87 files), branches 99.5 %, the rest
  100 %; schema test at version 8 (46) and 10 notes repository tests
  against Postgres; a script through the local API (made, searched,
  filtered, changed, refused, deleted, none left). Frontend 606 tests,
  statements 97.8 %, branches 92.2 %. Journeys 74 passed, 2 skipped, in
  one run. In the browser pane locally: the form, Jot, "dragons" finding
  "dragon", the tag chips, the phone header; both test notes deleted.

- **Notebook live:** Neon at version 7 and no `notes` before; after
  Flyway, version 8 with the table, six indexes, three constraints and the
  trigger. Through the site's address: a test note made, found in English
  and by tag, changed, refusals, a cross-site delete refused, deleted; 0
  notes before and after. A hostile search was stopped before the API by
  what looks like Cloudflare in front of Render (a 403 HTML page).

## Not verified

- CI on any of today's pushes.
- Why Vercel skipped `745148b` (the dashboard was not looked at). After
  the next push: the live `/notebook` empty, Jot in the header, six tools
  in the menu and no Rhyme Helper, no console errors.
- Typing in the editor and seeing Today change, in a browser (driven
  through the API instead); a real midnight; Jot from inside a story in a
  real browser (unit-tested on a story page).
- Firefox, Safari, a real phone.

## Open / next

1. If Rick wants to know why Vercel skipped `745148b`: Vercel → the project
   → Deployments. If a deploy ever seems missing again, compare the live
   script's name with the local build's, then push again or redeploy.
2. For the next migration, the same words worked: "apply migration V9 to
   Neon, then merge dev into main".
3. Next after the Notebook: Art Grab (needs file storage; check the free
   tier first) or the parked sign-in.
