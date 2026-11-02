# 2026-11-01 · Export: Your Work as Files You Keep (Step 34)

**Where it started:** Rick asked for an overhaul of the export: any item as
a folder of text files with everything in it (a story with its characters,
scenes and the rest, or every story), one character or everyone, targeted
exports and a dump that saves everything. The plan was presented first and
Rick said "Go".

## Done

- **Backend, a new feature `export`** (`backend/src/server/features/export/`
  and `src/app/api/export/route.ts`): `GET /api/export?target=…&id=…` with
  five targets (`story`, `stories`, `character`, `characters`,
  `everything`), one static parameterised read per table with no page
  limit, each row mapped by the owning feature's own mapper, the pieces
  hung under their story or world by the service (`bundleStories`,
  `assembleChapters`, pure). 400 with issues for a query that is not one of
  the five; 404 for a story or character that is not this account's. The
  features README gained its row.
- **Frontend:** `lib/export.ts` (the API function and types,
  `choiceFromSearch`), `lib/export-files.ts` (pure: documents in plain text
  or Markdown, the folders of each target, unique safe names,
  `About This Export`, `booklife.json`), `lib/zip.ts` (the one call to
  fflate, deterministic by time), `lib/save-file.ts` takes bytes,
  `lib/manuscript-file.ts` split into `safeFileName` (title-cased) and
  `cleanFileName` (as typed); the Export page at `/export` behind sign-in,
  the `Export` tool (seventh; "Seven tools to start with"), the "Keep a
  Copy" card on a story's overview and "Export this character" on a
  profile, the fake API answering `/api/export`, `fflate` 0.8.3 installed.
- **Notes:** build log step 34 with the flow diagram and the folder tree;
  this file; the summary's entry and state block; the decision log; the
  overview's feature paragraph and editor paragraph;
  `references/fflate.md` and its row in the references README.
- One commit on `dev` for the whole step, code and notes together, on
  Rick's "Commit the working tree changes with a sensible message" at the
  end of the session; then `08585c7` (a test count) and `31873ba` (the
  state block) as notes. Pushed on Rick's "Push dev": `a309ca7..31873ba`.

## Decided

- One request for the whole bundle, read on the server, rather than the
  page assembling an export from the existing routes: a dozen queries and
  one round trip however much there is, and the notebook's 200-note page
  can no longer cut a dump short. The decision log has the rejected
  options.
- The files are made on the page, as the manuscript download is (step 27);
  the API stays JSON-only; nothing leaves the site but the one `GET`.
- fflate for the zip (MIT, no dependencies, small) over a hand-written
  store-only writer. `references/fflate.md`.
- One character is one file, not a zip; everything else is a zip that
  opens as a folder.
- Titles (stories, chapters, scenes) are title-cased in file names as the
  editor shows them; names (people, worlds, entries, notes) are kept as
  typed. Names are unique within their folder without regard to case.
- Pictures are listed in the export, not included: the API door returns
  JSON only and a picture can be 10 MB. Rick, told so: "dont worry about
  pictures".
- Every zip export carries the notes tied to no story under `Notebook/`,
  beside the notes hung under their stories. Rick, told that a loose jot
  rode only in the whole-workshop export: "i do want any and all jots or
  notes exported". The service reads every note for every target (one
  read), the file builder writes `Notebook/` for every zip, and the hints
  on the page say so.
- Every zip carries `booklife.json`, the bundle as data with when and for
  whom it was made, so a future import loses nothing to the formatting.
- The repository test builds its workshop for an account made inside the
  transaction, not the local writer: the local database holds Rick's real
  stories, and reads of "everything" must not depend on them.

## Verified

- Backend `npm run check` against the Docker Postgres at V13 (Docker Desktop
  was off and was started): typecheck, lint, 1,197 tests in 114 files,
  coverage 99.95 / 99.38 / 100 / 100. The export feature's own: schemas
  (hostile targets and ids), repository with a fake database (parameters
  and mappers), repository against Postgres (8 tests: a whole workshop for
  a fresh writer beside a stranger's, injection strings read back
  unchanged, a stranger's rows never present), service (every target and
  refusal), route (200, 400 with issues, 404, 500 with the fallback, the
  security headers), the signed-out walk and SQL hygiene.
- Frontend `npm run check`: typecheck, lint, 1,026 tests in 90 files,
  coverage 97.66 / 92.29 / 97.6 / 98.72. The new: `zip.test.ts` (read back
  with fflate's own unzip, reproducible bytes, compression),
  `export.test.ts` (addresses, hostile ids in the query string only),
  `export-files.test.ts` (the whole story folder file by file in both
  formats, clashing and hostile names, everyone, one character, the whole
  workshop, an empty one, `renderDoc`), `ExportPage.test.tsx` (the choices
  read, a story from a link to a zip read back, a character to one file,
  everyone / every story / everything, the empty workshop, a refusal, out
  of reach, axe), plus `save-file` with bytes, `safeFileName` and
  `cleanFileName`, the headings test over the new words, the router's
  route lists, `site.test.ts` at seven tools.
- Chromium journeys, production build, phone and desktop:
  `e2e/export.spec.ts` (a story arriving from a link becomes
  `The Lane in the Mist.zip`, really saved by the browser and unzipped in
  the test to the six files promised, with axe clean; one character becomes
  `Mara Vale.md`) and `e2e/journeys.spec.ts` (seven tool cards): 22 passed,
  2 skipped by design. A first run failed against a stale `dist/` (the
  build step had run in the wrong folder); rebuilt, two failures were the
  test's own: `strFromU8` drops a byte-order mark, so the book file is
  decoded with `ignoreBOM` in both the unit test and the journey.
- `npm run format:check` clean after Prettier over the touched files.

## Not verified

- The whole Chromium suite: only the two changed spec files were run
  (the rest is untouched by this step). Firefox and WebKit not run.
- The live site: nothing pushed; Vercel and Render unchanged.
- The page by hand against the real backend: the browser pane opened
  `/export` on the dev servers and was sent to `/sign-in?next=/export`,
  which proves the guard and nothing more; no session, so the page itself
  was seen only through the journeys and the unit tests.
- Neon: no migration in this step; nothing to apply.
- The zip opened in Windows Explorer or macOS Finder by a person: the
  journey unzips it with fflate, which is the same library that wrote it.
  A store of a few hundred KB of prose was not tried at the 10 MB end.

## Open / next

- `dev` into `main` when Rick wants (no migration; nothing waits on Neon);
  he usually merges on GitHub himself. Then the live site: the Export tool
  on Vercel and the new route on Render.
- Follow-ups if wanted: the pictures' bytes in the zip (the API door would
  need a blob mode, and the zip could reach tens of MB); an import that
  reads `booklife.json` back; the manuscript download card could offer the
  folder too.
- `dev` was already one commit ahead of `origin/dev` (the five-second wait,
  `9f960fc`) before this session.
