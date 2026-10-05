# 2026-10-05 · Phase 2, step 18: Art Grab

**Where it started:** "continue booklife with artgrab". The free storage
options were checked first (dated in `../references/free-tier-limits.md`),
and the plan was presented with one decision: where picture files live.
Rick answered "no go ahead": no, he would not do any part himself; go
ahead, taken as option A, pictures in Postgres. Partway through, Rick sent
"apply migration V8 to Neon, then merge dev into main": both were already
done (live health at `schemaVersion` 8, `main` already holding all of
`dev`), so nothing ran, and those words were not taken as leave for V9.

## Done

- **18a** (`d4ca47e`): migration V9 (`art_assets` settled before its first
  row; `art_files` for the bytes; a picture-book page's place set by a
  trigger; two V1 keys renamed); `sharp` in the backend; the `art` feature
  and its routes (upload, list, one picture, its image and thumbnail, the
  page order); `guardUpload`; `picture()` responses kept `private` for a
  year; the proxy leaving a picture's caching and policy to its route and
  giving picture reads their own rate-limit bucket; world entries' picture.
- **18b** (`63ff033`): `/art` (Add a Picture with preview and drop zone,
  the gallery filtered by kind and story, The Picture Book), `/art/:id`,
  pictures on a story's overview, a character's profile and a world
  entry; `api(path, { form })`; `blob:` in the CSP's `img-src`; the
  placeholder page's tests on a made-up tool; two browser journeys and
  `answerArt()` for the older ones.
- **18c:** these notes: build log step 18, two decision-log entries, the
  references, the overview, the guides and the checklist.

## Decided

See `../architecture/decision-log.md` (2026-10-05: Art Grab keeps pictures
in Postgres, re-encoded by sharp; Art Grab's smaller choices). Smaller:
kinds are named Cover, Character, Picture-book page, Map, Other; the story
filter is labelled "Show pictures for" so the page has one field called
Story; a strip about a story (or a character) leaves that name off its
cards; an upload always sends its kind.

## Verified

- Backend: 945 tests (96 files) with `TEST_DATABASE_URL`, coverage 99.9 %
  statements, 99.4 % branches, 100 % functions and lines; the V9 schema
  block with a two-connection race; 11 art repository tests against the
  Docker Postgres 17.
- A scripted run through the local API, on `next dev` and on a production
  build: the camera data gone, the sizes, the headers, the refusals, the
  page order; nothing left after. The production build is where the
  proxy's header order was confirmed fixed (the first dev run showed
  `no-store` on a picture).
- Frontend: 674 tests (68 files), three full runs without a failure;
  journeys 78 passed, 2 skipped.
- The browser pane, against the local servers and sharp's real output:
  gallery, book reorder, a picture's page, the strips, a world entry's
  map; no console errors. Test rows made by a script and deleted after
  (0 pictures, 0 files; Rick's own story untouched).

## Not verified

- Anything live: V9 is not on Neon and `main` is not merged.
- CI on the two pushes.
- A 10 MB upload through Vercel's rewrite (no documented limit for
  external rewrites; to be tried live), and sharp's time and memory on
  Render's free instance.
- The `blob:` preview under the real CSP: `vite preview` sends no CSP, so
  only the live site will show whether the preview draws.
- Firefox, Safari, a real phone; dragging a real file onto the form.

## Open / next

1. On Rick's words, "apply migration V9 to Neon, then merge dev into
   main": Neon read first (version 8, no `art_files`), Flyway to 9, the
   table, trigger and constraints read back; then `main` merged and
   pushed. Then live: health at version 9; a test picture uploaded through
   the site's address (and a large one, near 10 MB), shown, its headers
   read (`private`, `sandbox`), deleted; `/art` in the browser pane with
   the preview drawing under the real CSP; and the live script's name
   compared with the local build's, in case Vercel skips the push again.
2. Sign-in was built later the same session (step 23, not live): see
   `2026-10-05-phase-3-sign-in-23.md`, which holds the combined next steps.
