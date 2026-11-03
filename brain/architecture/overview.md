# How BookLife is put together

Present tense: this describes the repo as it stands today (2026-10-05). When
it stops being true, fix it here and log the change in
[decision-log.md](decision-log.md). The step-by-step story of how it got this
way, with diagrams, is [build-log.md](build-log.md).

## The pieces

```
booklife-webapp/            monorepo, no workspace tooling: just npm --prefix
├─ frontend/    React 19 + TypeScript + Vite 7 + React Router 7    port 5174
├─ backend/     Next.js 16 route handlers, API only                 port 8457
├─ docker-compose.yml   Postgres 17 + Flyway (migrations run as a container)   port 5434
├─ tools/       images/ shrinks the forest photographs for the web
├─ .github/     CI on every push; the optional Actions deploy to Vercel
└─ brain/       this folder
```

Three processes when developing: Docker (database), the backend, the
frontend. The root `package.json` holds the shortcut scripts, Prettier and
the image tool; nothing in it ships.

**The ports are offset on purpose.** A Windows PostgreSQL owns 5432 and
SpaceLife's Docker Postgres owns 5433, so BookLife's is on 5434; the API and
the website likewise sit one above SpaceLife's (8457, 5174) so both projects
can run at once.

## How a request flows

```
browser → /api/health
        → vite dev proxy (dev only; same origin in production via a rewrite)
        → backend/src/proxy.ts            rate limits (sign-in, person, household), CORS, security headers
        → src/app/api/.../route.ts        HTTP only: whose request (the session cookie), guards, status codes
        → features/<name>/*.service.ts    the actual work (stories first; phase 2)
        → features/<name>/*.repository.ts SQL, parameterised, one place per feature
        → db/pool.ts                      one shared pg Pool on globalThis
```

The layering is the part worth keeping. A route handler first asks
`auth/current-account.ts`'s `authenticate()` whose request it is (the
account its session cookie belongs to; 401 before anything is read when
there is none), runs the guards (`http/write-guards.ts` for anything that
changes data), calls the service with that account, and
maps the result or the typed error (`http/feature-errors.ts`) to a status;
it holds no business logic. A service does the work and knows nothing about HTTP. A
repository is the only place SQL lives. That is why every layer is tested
on its own: routes with a `Request` and a faked service, services with a
faked repository, repositories against a real Postgres.

## Rules the code follows

- **Test everything; coverage floor 85%.** Every function, component, route
  handler, service and repository gets tests when it is written. Vitest runs
  with coverage inside `npm run check` in both apps and fails below 85% on
  lines, branches, functions and statements. Pages also get axe-core
  accessibility checks; the schema gets its own tests against Postgres.
  Browser journeys (`frontend/e2e/`) run the production build in Chromium,
  a phone and a desktop, in CI on every push, and in Firefox and WebKit by hand
  (`npm run e2e:browsers`, in Docker, with reduced motion; decision log
  2026-10-07).
- **Security is tested, not assumed.** Every API response carries nine
  security headers and the tests assert them; the website's hosting config
  carries a strict Content-Security-Policy that a test parses directive by
  directive; `eslint-plugin-security` runs with warnings fatal; a test fails
  on any query that is not parameterised; CI audits dependencies, scans for
  secrets and runs static analysis.
- **No AI at runtime.** BookLife never calls Claude, Anthropic's API, or any
  paid or closed-source AI service. If a feature truly needs it, a free
  open-source option is proposed first.
- **Nothing leaves the site.** Fonts and photographs ship with the website;
  the CSP allows the site's own origin only (and `blob:` images, for a
  picture shown before it is uploaded). A reader's words go to
  BookLife's own API and nowhere else.
- **Flyway owns the schema.** Migrations live in `backend/db/migration/V*__*.sql`
  and run via the `flyway/flyway:11` container. Application code never
  creates or alters a table, and an applied migration is never edited; the
  next change is a new `V2__…sql`. `GET /api/health` reports the applied
  version.
- **Every table carries `account_id`**, and every link between tables
  carries it too (composite foreign keys), so a row can never point at
  another account's row whatever the code does. Since step 23 the account
  is whoever signed in: the owner (who claimed the seeded writer) and the
  family members they invited. Sign-in added accounts, not columns.
- **Sign-in is BookLife's own.** Email and a scrypt-hashed password; a
  session token in an `HttpOnly`, `SameSite=Lax`, `Path=/api` cookie,
  stored only as its SHA-256; invites and reset links made by the owner,
  stored the same way, sent by hand. No email, no sign-in provider. Every
  route but the health check and sign-in's own is tested signed out
  (`app/api/signed-out.test.ts` walks them all).
- **Nothing wakes the database by itself** (step 33). `/api/health`, which
  the host probes every few seconds, answers without touching Postgres;
  `/api/health?database=true` is the deep check. Expired sessions and spent
  invites are pruned when someone signs in, not on a clock. The pool waits
  15 s for a connection, long enough for Neon to wake. The writing page keeps
  unsaved words in the browser (`lib/drafts.ts`) until the server has them,
  retries an away workshop with backoff (5 s, 15 s, 45 s, then every minute)
  and never retries a refusal unasked; a reload offers unsaved words back.
- **Settings are validated once, lazily.** `server/config/env.ts` parses the
  environment with zod on first use, so `next build` works with no database
  present, and a missing variable fails with a readable message that never
  contains a value.
- **Secrets live in `backend/.env.local` only.** Never in a `VITE_` variable,
  which is baked into the JavaScript visitors download. `.env.example` stays
  blank.
- **Frontend content is data.** All copy, tools and navigation live in
  `src/content/site.ts`; all colours, fonts and sizes in
  `src/styles/tokens.css`; the forest photographs are described by the
  generated `src/content/forest-images.ts`. A redesign should mostly be
  edits to those files.
- **Pure logic stays separable.** `lib/` holds functions with no React and no
  server in them, so they are tested in plain Node.

## Feature folders

`backend/src/server/features/<name>/`: `stories` (step 12) is the pattern
the rest copy; `characters` (step 13a) was the first feature nested under
another, and its parent is checked by the database (the composite foreign
key), not by a query before every write. Since step 31 (V12) a character
belongs to the writer and may be in a story: one with no story is a sketch,
`GET/POST /api/characters` reads everyone and starts one anywhere, and a
`PATCH` with `storyId` places, moves or takes out; the keys from scenes,
ties and pictures refuse a move while one of them names the character, and
the repository translates the refusal into words. On the website,
`/characters` lists everyone (sketches first) and a profile has an address
of its own, `/characters/:characterId`, beside the one under its story. `chapters` and `scenes` (step 14a)
hold the manuscript, with one read that returns the whole tree, one that
returns the same book with its prose for a download (step 27), and one
statement per reorder; `beats` (step 14c) holds the writer's side of the
beat sheet. `worlds` and `world-entries` (step 15) are the first features
that belong to the writer rather than to a story: a world can hold a
series, and a story points at it. `goals` (step 16) reads what Postgres
records: a trigger on `scenes` adds the words each save adds to the
writer's day, so the feature only reads the days back and sets the two
targets on the account. `notes` (step 17) is the Notebook: a note belongs
to the writer and may be tied to a story; Postgres keeps its search index
from the text, so the feature only queries it. `art` (step 18) is Art
Grab: the only feature that takes a file. An upload is a multipart form
read by `http/write-guards.ts`'s `guardUpload`, opened by sharp in
`art.images.ts` and kept as sharp writes it (WebP, 2000 px at most, a
thumbnail), the picture and its bytes saved in one statement; the bytes
come back from `/api/art/:id/image` and `/thumbnail` through
`http/responses.ts`'s `picture()`, kept privately by the browser. `export`
(step 34) is the one feature that reads every table and writes none: one
`GET /api/export?target=…` answers with a bundle of everything the target
holds (one story, every story, one character, everyone, or the whole
workshop), one static query per table with no page limit, each piece mapped
by its own feature's mapper; the website turns the bundle into files. Every feature's error extends
`features/feature-error.ts`, which is all the HTTP layer knows about. The contract and the planned list are in
[`backend/src/server/features/README.md`](../../backend/src/server/features/README.md).

## The editor

Since step 14, `/stories/:id` is the book editor: `pages/StoryPage.tsx` is a
shell that loads the story and the manuscript tree once and hands both to
the view the address names through React Router's outlet context
(`pages/editor/context.ts`): the overview (the story form, the world it is
set in, and the cast),
the manuscript (chapters and scenes, and since step 27 the whole book
downloaded as one .txt or .md file, made in the browser; since step 34 the
overview also leads to `/export` with the story chosen, where the whole
story becomes a folder of files, zipped on the page by `lib/zip.ts`), a scene to write
(`/stories/:id/write/:sceneId`), a chapter read as one (step 29b,
`/stories/:id/chapters/:chapterId`: every scene of the chapter on one page,
each in its own box, saving itself with the same hook as the writing page,
`pages/editor/autosave.ts`), the corkboard (step 28, in the outline's
place: a card per scene, dragged with dnd-kit, by chapter or a row per point
of view, stamped with the scene's status since step 29a; `/outline`
redirects there) and the beat sheet. The views change
what they must and hand the result back, so the rail
(`components/EditorNav.tsx`) always shows the book's true size. Since step
28 the rail also holds the binder (`components/Binder.tsx`), the book's
chapters and scenes as Scrivener shows them, a drawer on a phone; its tree
is the same manuscript the shell loaded, so it never fetches. The
corkboard's working parts are pure, in `lib/corkboard.ts`. The beat
sheet's fifteen beats, with their explanations and examples, are content in
`src/content/beats.ts`; the server keeps only the writer's notes and scene
links.

## The website talks to the API

From step 12 the website makes requests, through one door:
`frontend/src/lib/api.ts`. It only ever calls relative `/api/...` addresses
on the site's own origin (the Vite dev server forwards them to the backend;
a Vercel rewrite does on the live site, since 2026-10-04), sends `credentials: 'same-origin'`, and
treats an answer that is not JSON as "no backend here" (a static host serves
`index.html` for every path), so the live site shows a calm "out of reach"
notice instead of an error. Two tests in `src/test/security.test.ts` hold
this: `fetch` appears in that file only, and every address is `/api/...`.
Who is signed in is asked once a visit (`GET /api/auth/session`, in
`components/AccountProvider.tsx`); every page with a person's work sits in
`RequireSignIn`, and any 401 makes the door send `booklife:signed-out`,
so the guard sends the writer to /sign-in and back. The session cookie is
the API's and `HttpOnly`: the page never sees it. A picture is the one request that is not JSON: `api(path, { form })`
sends a `FormData` (the browser writes its type), and the answer is JSON
as always. Pictures are shown by `<img>` from `/api/art/:id/...` on the
same origin, through `lib/art.ts`'s `pictureSrc`. The shell also holds the
birthday greeting (step 35, `components/BirthdayGreeting.tsx`): on the
day, for the account whose email matches a fingerprint in
`content/site.ts`'s `celebrations`, a card over everything with confetti
(`lib/confetti.ts`, drawn on a canvas) and the tune (`lib/fanfare.ts`,
made by the Web Audio API), at sign-in and every half hour; the content
holds a SHA-256 of the address, never the address.

## The database today

Sixteen tables, at V13. Seven from V1: `accounts`, `worlds`, `world_entries` (everything inside
a world, by kind, nested), `stories`, `characters`, `art_assets`,
`announcements`. V2 added `stories.archived_at` (a story can be put away
without losing its status). V3 added `character_relationships`: one row per
pair of characters in canonical order, a kind from a checked list and a note,
both characters referenced together with the story and the account. V4
added the manuscript: `chapters` under a story and `scenes` under a chapter,
each ordered by a `position` unique per parent (deferred, so one statement
renumbers), the scene's prose in `body` with `word_count` as a generated
column Postgres keeps itself, a point-of-view character held to the same
story by a composite key, and `stories.target_words`. V5 added
`story_beats`: one row per story and beat (fifteen keys), the writer's note
and the scene it happens in. V6 tightened `world_entries` before anything
wrote to it: a parent is in the same world (a composite key), a trigger
refuses a move that would put an entry inside itself, and the kinds are
place, landscape, culture, religion, history, faction, creature, object,
language and map. V7 added `writing_days` (one row per account and local
date, the words added that day), a trigger on `scenes` that fills it as
scenes save, and three columns on `accounts`: `time_zone` (only names
Postgres knows; the website sets it from the browser) and a daily and a
weekly word target. V8 added `notes`: a title or a body, a source, clean
tags (a checked list), one optional story that only clears the link when
it goes, and a generated English `tsvector` over the title, body and
source with a GIN index for search. V9 settled `art_assets` before its
first row (PNG, JPEG, WebP or GIF only; a size; a character held to the
picture's story; a picture-book page's place set by a trigger that locks
the story) and added `art_files`, the bytes of each picture and its
thumbnail, keyed by the picture and deleted with it: the one table with
no id or timestamps of its own. V10 gave
`accounts` an email, a password hash, an owner flag (one owner at most)
and a last-signed-in time, and added `sessions` and `invites` (join, or
reset for one account), each keeping only a SHA-256 of its secret. V11
gave `scenes` a `status`: to do, in progress, first draft, revised or
done, or NULL. V12 let `characters.story_id` be NULL (a sketch: a character
idea outside any story), named the story key `characters_story_fkey`, added
the seven sketch columns (`tagline` 200, `appearance`, `voice`, `wants`,
`fears`, `wound`, `secret` 5 000 each, all `DEFAULT ''`) and two indexes
for the Characters page. V13 made that key `ON DELETE SET NULL (story_id)`:
a deleted story keeps its cast as sketches, and the API deletes them first,
in the same statement, only when the writer chose that. The diagram and every constraint are in
[build-log.md, step 6](build-log.md#step-6--database-migration-v1),
[step 12](build-log.md#step-12--my-stories-the-first-tool),
[step 13b](build-log.md#step-13b--the-relationship-map),
[step 14](build-log.md#step-14--the-book-editor),
[step 15](build-log.md#step-15--worldbuilding),
[step 16](build-log.md#step-16--goals),
[step 17](build-log.md#step-17--notebook),
[step 18](build-log.md#step-18--art-grab),
[step 23](build-log.md#step-23--sign-in-for-the-owner-and-a-few-family-members) and
[step 29](build-log.md#step-29--a-scenes-status-and-a-chapter-read-as-one) and
[step 31](build-log.md#step-31--characters-of-their-own-and-the-sketch) and
[step 32](build-log.md#step-32--deleting-a-story-asks-about-its-cast).
