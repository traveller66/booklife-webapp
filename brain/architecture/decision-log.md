# Decision log

Append-only. Newest last. Each entry: what was decided, why, and what was
turned down. The rejected option is usually the useful part later. The
narrative around each decision is in [build-log.md](build-log.md).

---

## 2026-10-03 · The same stack as SpaceLife, by choice not by copy

React + Vite + TypeScript for the site, Next.js route handlers for the API,
Postgres with Flyway in Docker. Each was re-examined against "best possible"
for BookLife and kept on its merits: the site is static and client-routed;
the API needs Node and a Postgres driver and nothing more; Flyway keeps the
schema in plain SQL that works unchanged on a hosted database. **Rejected:**
Spring Boot (a second language in a one-person project), npm workspaces
(tidier, but per-folder packages deploy to Vercel and the Node hosts with no
extra settings), Tailwind (fights a Claude Design hand-off; CSS Modules with
one tokens file maps onto it directly).

## 2026-10-03 · No Java on the PC

The brief listed Java 21 as a prerequisite. Flyway runs from its Docker
image, which carries its own Java, and the backend is Node. Nothing was
installed.

## 2026-10-03 · Migrations in `backend/db/migration`, docs in `brain/docs`

The brief named `backend/src/main/resources/db/migration` (a Maven and
Spring convention; a Next.js backend has no such folder) and a root `docs/`.
Both moved to where SpaceLife keeps them, so habits and guides transfer.

## 2026-10-03 · Ports 5434 / 8457 / 5174

A Windows PostgreSQL owns 5432 and SpaceLife's Docker Postgres owns 5433;
SpaceLife's API and site own 8456 and 5173. BookLife takes the next number
of each so both projects run at the same time.

## 2026-10-03 · Fonts ship with the app

`@fontsource-variable/fraunces` and `@fontsource-variable/nunito` are
bundled by Vite. **Rejected:** Google Fonts (SpaceLife's choice): a request
to a third party on every visit, which leaks the visitor's IP and breaks
offline, against BookLife's promise that nothing leaves the site.

## 2026-10-03 · Tests from the first file, coverage floor 85%

Rick: "testing for everything", then "happy with 85% coverage at a min
across the board". Vitest with v8 coverage runs inside `npm run check` in
both apps and fails under 85% on all four measures. **Rejected:** 100%,
which produces fake tests for unreachable defensive branches; and adding
tests later, which SpaceLife did and regretted.

## 2026-10-03 · Security testing as a first-class concern

Rick: "as much security testing as possible". A strict CSP and HSTS on the
website, nine security headers on every API response, `eslint-plugin-security`
with warnings fatal, axe-core on every page, a SQL-hygiene test that fails on
interpolated queries, hostile-input tests at every boundary, and in CI an
`npm audit`, gitleaks and Semgrep. Each defence has a test that would fail
if it were removed.

## 2026-10-03 · The backdrop is a photograph with an SVG atmosphere on top

Three versions in one day at Rick's direction: a flat butterfly garden, a
painted "redwood pixie forest" in SVG, then "actual images". Two Unsplash
photographs (same photographer, same light), one tall for phones and one
wide for desktops, under a blue wash, with mist, pixie lights and
butterflies drawn in SVG over them. Served from the site's own origin as
AVIF and WebP, shrunk by `tools/images/optimise.mjs`. **Rejected:**
hot-linking Unsplash (breaks the CSP and the privacy promise); one photo for
every screen (a tall and a wide screen cannot share a crop).

## 2026-10-03 · Butterflies are randomised in the browser, not in CSS

"They all go in the same direction": six wing beats in lockstep. CSS
`animation-delay` can only give fixed offsets, and inline styles are
forbidden by the CSP, so `lib/animation.ts` starts every animation at a
random point through the Web Animations API on each page load, a
butterfly's two wings sharing one offset. Rule from Rick, pinned by a test:
at least three blue butterflies in different shades in the band phones can
see.

## 2026-10-03 · Random UUID ids, not counting numbers

Every table's `id` is `gen_random_uuid()`. A counting id lets a stranger
probe `/stories/8` after seeing `/stories/7` once the site is public.
**Rejected:** bigint identity (smaller, faster to index, guessable).

## 2026-10-03 · Worlds stand apart from stories; one `world_entries` table

A world can hold a series, so stories point at worlds and never the other
way. Inside a world, locations, landscapes, scenes, cultures, religions,
histories and maps are one table told apart by `kind` and nested by
`parent_id`. **Rejected:** a table per kind (seven near-identical tables;
cross-references and search would span all of them).

## 2026-10-03 · Composite foreign keys carry `account_id`

`(world_id, account_id) REFERENCES worlds (id, account_id)` and the same for
every link. Postgres enforces that a row never points at another account's
row, whatever bug the service code has. **Consequence:** `ON DELETE SET NULL`
must name its column (`SET NULL (world_id)`, Postgres 15+), or it nulls
`account_id` too. The schema test caught exactly that on the first run and
V1 was corrected before it was committed anywhere.

## 2026-10-03 · The local account is seeded by V1

Phase 1 has one writer and no sign-in. V1 inserts an account with a fixed id
so the backend can find it without configuration. Sign-in later adds real
accounts beside it. **Rejected:** a config variable for the owner (one more
thing to set, and nothing for the foreign keys to point at on a fresh
database).

## 2026-10-03 · CI deploys to Vercel only when a repository variable says so

The brief asked for a GitHub Actions deploy with three secrets, and for the
docs to explain Vercel's own Git integration as the simpler alternative. The
workflow exists but its deploy job runs only when the repository variable
`DEPLOY_FRONTEND_FROM_ACTIONS` is `true`, so the repo starts on Git
integration (no tokens to manage) and can switch by flipping one variable
and adding the secrets, without editing YAML. **Rejected:** a workflow that
fails on every push to `main` until the secrets exist.

## 2026-10-03 · Semgrep rather than CodeQL for static analysis

The GitHub repository is private. CodeQL is free only on public
repositories; Semgrep's open-source rules run free anywhere. Switch to
CodeQL if the repo ever goes public.

## 2026-10-03 · Pixies are made of light, not drawn

Rick's wife "doesn't like the butterflies as they are", after three drawn
versions. Over a photograph, any drawn creature reads as a sticker; a point
of light with a glow and a few twirling sparkles reads as something *in*
the forest. So the butterflies are gone and three pixies (blue, gold, pink)
wander instead: small, slow (a circuit takes 64 to 89 s), each on its own
irregular path with a second, quicker jitter on top so no two moments
repeat. **Kept from the butterfly days:** blue is always among them, where
phones can see it, pinned by a test; every animation starts at a random
phase in the browser.

## 2026-10-03 · The mist opens where a pixie is: a luminance mask kept in step by `data-sync`

Rick: "if they enter have the mist where they are disappear". The three SVG
mist layers sit in one group under a `<mask>`; the mask is white with a soft
black disc per pixie, and each disc carries the *same* classes as its pixie
(the same wander keyframes, the same breathe and jitter), so the hole and
the light follow one path. The random-phase scatter would normally pull
them apart, so elements carry `data-sync`; animations with the same
`data-sync` and the same animation name get one offset, applied as a shared
**start time** rather than a seek. A seek leaves a compositor-driven
animation (the pixie's transform) "pending" until the compositor confirms
it, while the mask's copy runs on the main thread; measured in headless
Chromium that put them ~280 ms apart. A shared start time put them at
exactly the same millisecond. **Rejected:** moving the discs from
JavaScript each frame (work on every frame for a decoration, and nothing
for reduced-motion readers to switch off); cutting the mist with a second
pixie layer in a blend mode (blend modes cannot remove what is beneath).

## 2026-10-03 · The two photos need not share a photographer

The original pair were both by Zetong Li so they would read as one place.
When the wide photo changed to Griffin Quinn's mossy glade, the rule became
*the same kind of place in the same kind of light* (misty temperate
rainforest, soft diffuse daylight), which the pair still satisfy. The
sunrise grade and the blue wash sit over both and pull them together.

## 2026-10-04 · A story is put away with `archived_at`, not a status

Step 12 needed "archive". `status` already says where a story stands (idea,
drafting, revising, finished) and putting a finished story away must not
erase that, so V2 adds `archived_at TIMESTAMPTZ` (NULL = on the shelf) with
a partial index for the default list. **Rejected:** an `archived` value in
the status CHECK list (loses the real status, and needs a migration anyway);
a boolean (loses *when*).

## 2026-10-04 · The account is one function, not a parameter everywhere

`server/auth/current-account.ts` returns the seeded local writer. Routes call
it and pass the id to services, which pass it to repositories, so every
query already names its account. Sign-in in phase 3 changes that one
function to read a session; nothing below it moves.

## 2026-10-04 · Partial updates use COALESCE, never assembled SQL

`UPDATE stories SET title = COALESCE($3, title), …` with a `CASE WHEN
$7::boolean` pair for fields that may be set to NULL on purpose (`world_id`,
`archived_at`). The statement never changes shape, so the SQL-hygiene test
can hold the line that no query is built from strings. **Rejected:** a
query builder or a `SET` clause joined from an array (the first dynamic SQL
in the project, for a five-column table).

## 2026-10-04 · One door to the network, and "not JSON" means "no backend"

`frontend/src/lib/api.ts` is the only file that calls `fetch`; it accepts
relative `/api/…` paths only. An answer whose content type is not JSON is
treated as *unreachable*, because a static host (Vercel, `vite preview`)
answers `index.html` for `/api/…` until the backend is hosted. The pages show
one calm notice for that case and the server's own words for every other.
The phase 1 test "makes no network calls" was retired on purpose and
replaced by two: fetch lives in that one file, and every address is
`/api/…`. **Rejected:** probing `/api/health` first (a second request on
every page, to learn what the first request tells you anyway).

## 2026-10-04 · Browser journeys fake the API in the browser; CI stays as it is

The Playwright journeys for My Stories run against the static production
build with `page.route` answering `/api/stories…` from an in-memory store,
plus one journey with no fake at all that proves the "out of reach" notice.
So the e2e job needs no backend or database, and the same journeys run
unchanged against the live Vercel address. The real stack is verified by
hand (curl, and the browser against the dev servers) and written up in the
build log. **Rejected:** a backend + Postgres in the e2e job (minutes of CI
per push for what the backend's own 178 tests already prove).

## 2026-10-04 · `main` stays at phase 1 until the backend is hosted

Merging step 12 to `main` would deploy a Stories page that can only show the
"out of reach" notice. `dev` carries phase 2 until go-live steps 18–20 put
the backend online; then `main` catches up in one merge.

## 2026-10-04 · The shape of step 13 (Characters), agreed before it is built

Profiles first (13a), the relationship map second (13b) once the profiles
are verified, so the first nested feature settles routes and pages before
the first many-to-many table. A relationship is **one row** per pair, read
from both sides, with a free-text note about the pair; its kind is a CHECK
list (family, friend, ally, rival, enemy, lover, mentor, colleague, other).
**Rejected:** two rows per relationship (each side with its own note:
doubles the writing and lets the two halves drift); a free-text kind
(cannot be filtered or drawn). Rick: "I will follow your advice on these
decisions."

## 2026-10-04 · One error base for every feature

`features/feature-error.ts` holds `FeatureError<Code>`; `StoryError` and
`CharacterError` extend it with their own narrow code types. The HTTP layer
maps the base alone: `not_found` → 404, any other refusal → 400 with its
issues. A new feature therefore adds no `instanceof` to `respondToError()`.
**Rejected:** one shared error class with a union of every feature's codes
(every feature would import every other's vocabulary); a status code on the
error itself (the service would then know HTTP).

## 2026-10-04 · The database checks a nested row's parent

Adding a character to a story runs one `INSERT`; if the story is not this
account's, the composite foreign key `(story_id, account_id)` refuses it and
the repository answers "No such story." (404). Reading an unknown story's
cast asks `storyExists` only after the cast came back empty, so the common
path is one query. **Rejected:** a "does the story exist?" query before every
write (a second round trip that proves nothing the constraint does not).

## 2026-10-04 · Characters has a way in, and a profile's address names its story

`/characters` (the Workshop menu) lists the shelf, each story a door to its
cast, because a character always belongs to one story. A profile lives at
`/stories/:id/characters/:characterId`, and the page treats a character whose
`storyId` is not the URL's as not found. **Rejected:** redirecting
`/characters` to `/stories` (loses the explanation of where characters live);
a flat `/characters/:id` (a link would not say whose story it opens).

## 2026-10-04 · A relationship's rules live in V3, not in code

`character_relationships` holds one row per pair in canonical order
(`CHECK (character_a < character_b)`, which also forbids a self-relation), one
row per pair (`UNIQUE (character_a, character_b)`), and both characters
referenced together with `story_id` and `account_id` against a new unique key
on `characters (id, story_id, account_id)`, so a pair can never span two
stories or two accounts. The service only sorts the pair; the repository only
translates Postgres's refusals (unique → "already linked", the character
keys → "not in this story", the story key → 404). **Rejected:** checking the
same rules in the service first (a second query per rule, and a rule the
code can forget is not a rule).

## 2026-10-04 · Ties are made on a profile; the map only shows

A relationship is added, changed and removed from a character's profile, where
the writer is already thinking about that character; the story page draws the
map and lists every tie in words, each a link to a profile. **Rejected:** a
second form on the story page (already long with the story and the cast), and
a drag-to-connect map (a library, and nothing a keyboard user could do).

## 2026-10-04 · The map is plain SVG from a pure layout

`lib/relationship-map.ts` turns the cast and the ties into circle positions
and line midpoints with no React or SVG in it, tested in plain Node; the
component draws what comes out and marks the drawing `aria-hidden`, because
the list under it carries the same facts for everyone. **Rejected:** a graph
library (a dependency for one picture, and a layout nobody could test
without a browser); the drawing as the accessible surface (SVG text is a
poor screen-reader experience, and lines have no words).

## 2026-10-04 · Dependabot targets `dev`, and gitleaks skips Dependabot's PRs

Dependabot's PRs go to `dev` (`target-branch`), because `main` is the
release branch and only ever receives `dev`; the first PR without it was
merged into `main` and `main` had to be merged back. The gitleaks step runs
on every push and on every pull request except Dependabot's own, where
GitHub's read-only token cannot list the PR's commits and the job failed
with a 403 whatever `permissions:` said. **Rejected:** a personal access
token for that job (a long-lived secret to protect, for a scan the push
run does anyway minutes later); dropping the PR scan altogether (a human's
PR could still carry a leaked key).

## 2026-10-04 · The editor is the heart of the app, and it lives at the story's address

Rick's direction for step 14: the book editor and organiser is the main part
of BookLife. So `/stories/:id` *is* the editor (one shell that loads the
story and the manuscript once, with the overview, the manuscript, a scene to
write, the outline and the beat sheet nested under it), the shelf card says
"Open in the editor" and carries the book's size, and the home page's first
button opens the shelf. Worldbuilding moved from step 14 to step 15.
**Rejected:** a separate `/editor/:id` address (every existing link and
journey already pointed at `/stories/:id`, and a story page that was not the
editor would have been a second door to the same room).

## 2026-10-04 · Prose is plain text, one scene at a time, saved by itself

A scene's body is a plain `TEXT` column edited in a wide textarea: a blank
line is a paragraph, and the words save themselves a moment after typing
stops, on Ctrl+S, on the Save button and when the page is left with changes
pending. **Rejected:** a rich-text editor library (a large dependency to
audit, HTML to sanitise on both sides, and nothing a first draft needs);
one document for the whole book (a 90,000-word textarea, and no place for
the outline to hang its facts); saving only on a button (a writer who
forgets loses an afternoon).

## 2026-10-04 · Pages are counted, not stored

The editor shows "about 5 pages" at 250 words to the manuscript page (the
convention for a double-spaced typescript). A page break is a fact of
layout, not something a writer organises by, so there is no pages table and
no page column. **Rejected:** pages as a level between chapter and scene
(nothing to put in them that a scene does not already hold).

## 2026-10-04 · Postgres counts the words

`scenes.word_count` is a generated column kept by Postgres from the body
(runs of non-whitespace), so the count on the shelf, the rail and the
outline can never drift from the prose, whatever path saved it. The writing
page counts the same way in JavaScript (`lib/words.ts`) for the live number
while typing. **Rejected:** counting in the service on save (one more code
path that could forget) and summing on the client (the shelf would have to
fetch every scene of every story).

## 2026-10-04 · Order is a position per parent, unique and deferred; gaps are fine

Chapters are ordered by `position` within a story and scenes within a
chapter. The unique key is `DEFERRABLE INITIALLY DEFERRED` so one UPDATE
can renumber a whole list through a transient duplicate, and a reorder is
one statement that does nothing unless the list names every row exactly
once (the service turns "fewer rows than named" into a refusal). A deleted
row leaves a gap, which every reader tolerates by ordering by position then
id; the next append goes after the highest. Moving is done with up and down
buttons rather than drag, so a keyboard can do it and a test can prove it.
**Rejected:** fractional positions (clever, and a nightmare to read in
`psql`); renumbering on every delete (a second statement for no reader's
benefit); drag-and-drop (a library, and nothing a keyboard user could do;
it can sit on top of the buttons later).

## 2026-10-04 · The beat sheet is content; the server keeps only the writer's part

The fifteen beats of the three-act structure, with what each is for, an
example and where it usually falls, live in `frontend/src/content/beats.ts`
and change there only. The server (migration V5, `story_beats`) stores one
row per story and beat: the writer's note and the scene it happens in. The
placement check is arithmetic in `lib/beats.ts`: the chosen scene's middle,
in words from the start of the book, against the target length (or the
draft's own length once it is longer), compared with the beat's usual
range. The explanations and examples are written for BookLife; the examples
come from novels in the public domain (A Christmas Carol, Pride and
Prejudice, The Wonderful Wizard of Oz, Treasure Island, Jane Eyre), so
nothing here leans on anyone's copyrighted text. **Rejected:** storing the
explanations in the database (they are not the writer's data and would need
a migration to reword); any AI judging the structure (the project rule, and
a percentage of the book is a fact a writer can argue with).

## 2026-10-04 · Go-live: Neon, Render, and a Vercel rewrite; the live database starts empty

The hosted pieces are the ones the guides recommended: the database on Neon
(free, Postgres 17, `us-east-2`), the backend on Render (free instance
`booklife-api` in Ohio, beside Neon, built from `main` with the health
check on `/api/health`), and the website on Vercel as before, reaching the
API through a rewrite of `/api/:path*` so the browser only ever sees one
origin (no CORS in play, the strict `connect-src 'self'` unchanged, and
first-party cookies when sign-in comes). Rick chose to start the live
database empty rather than copy his local writing across; the local
Postgres stays his drafting copy until he decides otherwise. Flyway ran
from the Docker image against Neon's direct connection string, read from
the git-ignored `backend/.env.neon.local`, so no secret touched a shell
history or a chat. **Rejected:** a Render Postgres (deleted after 30 days
on the free plan); the website calling Render's address directly (CORS,
a wider CSP, third-party cookies); deploying the website from GitHub
Actions (one developer, one mover; the switch is three settings later).

## 2026-10-04 · The "out of reach" notice tries once more by itself

Render's free service sleeps after 15 idle minutes and takes up to a
minute to wake, during which a call through the rewrite can fail. The
notice now says so in the reader's terms and tries again by itself once,
eight seconds after it appears; the page passes `autoRetry` only on its
first attempt, so a backend that is truly away shows the notice once and
waits for the button. **Rejected:** a pinger to keep Render awake (it would
burn the 750 free hours BookLife and SpaceLife share, and is the kind of
thing free tiers forbid); retrying forever (a page that never settles).

## 2026-10-04 · Titles and headings in title case; the mist brightened

Rick's rule, for the whole app and from now on: every title and heading is
in title case, with only the small words (a, the, of, and, the short
prepositions) lower-case. It is applied in two places so it can never
drift: the heading strings in `frontend/src/content/` are written in title
case and `content/headings.test.ts` holds every `heading`, `headline`,
`eyebrow` and `name` to `lib/text.ts`'s `titleCase()`; and a title the
writer typed (a story, a chapter, a scene) is shown through the same
function while the stored text stays exactly as typed, so "huhuhu" is
"Huhuhu" on the shelf and "huhuhu" in the database. People's names are not
titles and are left alone. Separators (a colon, a dash, a middle dot) start
a new title, so "Act One · The World as It Is" works. At the same time the
"mist" behind headings over the forest photograph was brightened (the
radial gradient's peaks from 0.56 to 0.88) for contrast, at Rick's
request. **Rejected:** CSS `text-transform: capitalize` (it capitalises
"The" and "Of" alike, and the rule is about which words); title-casing the
stored text (the writer's spelling is theirs; a display rule can be changed
later without touching data).

## 2026-10-04 · The shelf is named after the writer, before there is sign-in

Rick wants "Natahlia’s Stories" rather than "My Stories", from whoever is
signed in. Sign-in is phase 3, but the seeded account already has a
`display_name`, so the name can be the writer's now: an `accounts` feature
(`GET /api/account`, `PATCH /api/account` with a name of 1 to 80
characters), loaded once by the site's shell (`AccountProvider`) and read
by every place the tool is named (the shelf's eyebrow, the Workshop menus,
the footer, the home page card) through `storiesTitle()`, which puts the
possessive and the title case on it. A small "Your name" line on the shelf
sets it. While the account still has the seeded name, or has not loaded,
or the backend is away, the label stays "My Stories", so nothing waits on
it and a static site is not wrong. Sign-in later changes which account
`current-account.ts` answers with, not any of this. **Rejected:** keeping
the name in the browser only (it would differ between devices and be lost
with the cache); a settings page (one field does not need a page);
blocking the shelf on the account request (a label is not worth a wait).

## 2026-10-05 · Worldbuilding: worlds belong to the writer, and the database holds the tree's rules

A world belongs to the writer, not to one story, as V1 already had it: one
world can hold a series, and a story points at its world from the overview
(`stories.world_id`, which deleting a world clears). Inside a world,
entries nest (a town in a region in a continent) and the rules of that
nesting live in Postgres, as every other rule in BookLife does: V6 makes
the parent key `(parent_id, world_id, account_id)`, so a parent is always
in the same world, and a trigger refuses a move that would put an entry
inside itself however far down, after locking the world's row so two moves
at once cannot both pass. Deleting an entry lifts what was inside it to the
top of the world; deleting a world takes its entries. The kinds were
settled while the table was still empty everywhere: place (stored as
`location`), landscape, culture, religion, history, faction, creature,
object, language and map. V1's `scene` went, since the manuscript has had
scenes since V4 and one word should mean one thing. A map is words for now;
its picture comes with Art Grab through the `art_asset_id` V1 already has.
**Rejected:** checking loops only in the service (two moves at once would
each see a tree without the other and both pass); a `story_settings` table
under each story, as the features README once planned (it would split one
world across a series); moving an entry to another world (not offered; the
key refuses it for anything with entries inside); links between entries
beyond nesting, and a scene's "Where" pointing at a place (later steps, if
wanted).

## 2026-10-05 · The mist reaches left of the text; an eyebrow in it is darker

The radial haze behind text on the photograph now extends further to the
left and above than to the right, because text starts on the left and a
pseudo-element hanging off the left edge can never cause a sideways scroll
(the right side stays inside the page gutter, as before). An eyebrow inside
the mist takes blue-700 instead of blue-600 and a denser halo of its own:
it is the smallest text on the photo and sits at the corner a centred haze
reaches least. Prompted by Rick's screenshot of the live home page in a
wide window. **Rejected:** a solid backing behind the eyebrow (a shape, and
the mist was chosen to be a haze, never a shape); a separate rule for the
home page's hero only (every block over the photo starts the same way).

## 2026-10-05 · Goals: Postgres counts the words added, on the writer's own day

A writer's day is recorded where the words are kept. V4 already had
Postgres count a scene's words (`word_count`, generated from the body), so
V7 adds a trigger on `scenes` that, after a save, adds the gain in that
count to the writer's row for the day in `writing_days`, one upsert per
save. No code path that writes a scene can forget to count, there is no
read-before-write to race, and two saves at once both count. The rules,
decided with Rick: only words added count (a save that cuts words, a
deleted scene or a moved one changes nothing, so revising is never
punished); goals belong to the writer, not to a story (the targets are two
columns on `accounts`); a day is the writer's local day, midnight to
midnight in `accounts.time_zone`, which the website sets from the browser
once when it differs and which only accepts names Postgres knows; weeks
run Monday to Sunday; a streak is days in a row at the daily target (one
word while there is none), still alive until a whole day passes without
it; history starts the day V7 ran. **Rejected:** counting in the scenes
service (planned first; it would read the old count, then write, and a
second path that saves a scene could skip it); storing every save (a log
nobody reads, when the page needs one number a day); a backfill from the
words already in scenes (nobody knows which day they were written); a
chart library (thirty bars and a line are a little SVG, and nothing leaves
the site); the server's clock or UTC as the writer's day (a writer in
Chicago would see "today" end at seven in the evening).

## 2026-10-05 · Rhyme Helper is out of the app

At Rick's request, Rhyme Helper is gone: the tool, its placeholder page
(`/rhymes` is now simply not found), its place on the roadmap, the About
page's line about rhymes coming from a pronouncing dictionary, and its icon.
The workshop has six tools and the roadmap twenty-two; `site.test.ts` holds
both counts to what the pages say, and holds the name out of the content.
Tests that used it as their example of a placeholder now use Art Grab.
**Rejected:** keeping it on the roadmap as "planned" (Rick asked for it out
of the app, not postponed); leaving `/rhymes` to redirect somewhere (nothing
ever lived there, so there is nothing to keep a link to).

## 2026-10-05 · The Notebook: the writer's notes, searched by Postgres, jotted from anywhere

A note belongs to the writer and can be tied to one story; deleting the
story keeps the note and only clears the link. Search is Postgres's own
full-text search in English: V8 keeps a generated, weighted `tsvector`
over the title, the body and the source with a GIN index, and the site
sends what the writer typed to `websearch_to_tsquery`, so a phrase in
quotes and a minus before a word work, "dragons" finds "dragon", and no
input can be a syntax error. It does not match part of a word or a typo.
Tags are free words kept lowercased, trimmed and single-spaced by a CHECK,
at most twenty, and are filtered on their own. A list answers at most 200
notes, newest first or best match first, and says when there were more.
Jot, in the header of every page, saves a note without leaving the page
and ties it to the story open at the time unless the writer unticks it.
A clipping's source is shown as text, never as a link, so the site never
sends anyone to an address a note holds. **Rejected:** `ILIKE` substring
search (no word forms, no ranking, and a full scan per keystroke); a
search library or service (the database already has one, and nothing
leaves the site); tags as their own table (a checked array is enough for
one writer and keeps a note one row); linking notes to characters and
places now (a later step if wanted); a web clipper (it would mean fetching
other sites).

## 2026-10-05 · Art Grab keeps pictures in Postgres, re-encoded by sharp

Rick chose, from three, to keep the bytes in Postgres: `art_files` (V9)
holds the picture as kept and its thumbnail, one row per picture, apart
from `art_assets` so a list never reads a file it does not show. It needs
no new account, no card and no new secret, works the same on the PC and on
Neon, is tested against the real database, and a picture's file goes in
the same statement that deletes the picture. Neon's 0.5 GB is the limit,
shared with the writing: at a few hundred kilobytes a picture, about a
thousand pictures. `storage_key` still says where the bytes are
(`art_files/<id>`), so moving them to a bucket later is a copy, not a
redesign. Every upload is opened by sharp and kept as sharp writes it,
never as sent: its first bytes and sharp must agree on PNG, JPEG, WebP or
GIF (never SVG), 40 megapixels at most judged from the header, 10 MB at
most; turned upright, shrunk to 2000 px on its longest side, written as
WebP (which drops what a camera records about where and when), with a
400 px thumbnail. The bytes are served by the API at `/api/art/:id/image`
and `/thumbnail` on the site's own origin, so the website's CSP needs only
`blob:` added (for the preview before sending); they are kept `private`
by the browser for a year, since a picture never changes at its address,
and never by Vercel's CDN. **Rejected:** Cloudflare R2 (10 GB, no download
fees, but a card must be on file before it can be switched on, and use
past the free tier is charged: against the free-tier rule); Backblaze B2
(10 GB with no card, but a new account, a secret on Render and a stand-in
for local work, for a need one writer does not have yet); Render's disk
(lost on every spin-down); keeping files as sent (a script, a polyglot or
a GPS position would be kept with them); keeping full size (print quality
is not this tool's job, and it would fill Neon).

## 2026-10-05 · Art Grab's smaller choices

`art_files` has no id or timestamps of its own: it is the bytes of one
picture, keyed by the picture's id and written once, and the schema test
names it as the one exception. A character in a picture is held to the
picture's story by a composite key, and moving the picture to another
story lets go of the character unless the change names one. A
picture-book page's place is set by the database (`art_assets_place_page`
locks the story's row, so two pages added at once both get a place) and
reordered in one statement, as chapters are; this step puts pages in
order only, with no text on the page and no spreads. A world entry shows
one picture through V1's `art_asset_id`; deleting the picture only clears
it. The proxy's headers win over a route's in Next.js, so for a picture
read it leaves `Cache-Control` and the CSP to the route; picture reads
spend from a rate-limit bucket of their own, so a gallery's thumbnails
cannot use up what the rest of the site needs. Beside its title (a card,
a book page) a picture's alt text is its description alone, empty when
there is none, so a screen reader does not read the name twice; standing
alone it falls back to the title. With every tool built, the placeholder
page stays for tools added later, and is tested with one made up for its
test. **Rejected:** a separate `book_pages` table (a page is a picture of
kind `page`; a table would split one thing in two); counting thumbnail
requests against the same rate limit (a first visit to a full gallery
would lock the writer out for a minute); deleting the placeholder page
(adding a tool in `site.ts` should still give it a page).

## 2026-10-05 · Sign-in: email and password kept by BookLife, family by invite

Rick wants "a few family members" to work on their own stuff. Email and
password are kept by BookLife itself: passwords hashed with Node's own
scrypt (N 2^15, r 8, p 1: 32 MiB, affordable one at a time on Render's free
512 MB; the cost travels in each hash, so it can rise later), sessions as
random 256-bit tokens in an `HttpOnly`, `SameSite=Lax`, `Path=/api` cookie
for thirty days (`Secure` in production, not on http://localhost), only
their SHA-256 stored. The first person to register claims the seeded writer
and the work in it, and is the owner; after that, joining takes an invite
link the owner makes and sends by hand (used once, within a week), and a
forgotten password is a reset link from the owner, which also signs that
person out everywhere. No email is ever sent. Every route calls
`authenticate()` before reading a body, so a stranger's request costs one
indexed lookup at most and a 10 MB upload is never read. The proxy allows
ten sign-in attempts a minute per address, gives each signed-in person an
allowance of their own and a household (one address) five people's worth.
The owner can, by making a reset link, take over a family member's
account; that is inherent in "the owner looks after the family", and the
reset signs the person out, so they would notice. **Rejected:** sign-in
through Google or another provider (nothing leaves the site, and it would
need an outside account); open registration (anyone who found the site
could fill the free 0.5 GB); closed after the owner (the family could not
join); reset by email (an outside service, and money past a free tier);
JWTs (a session that cannot be ended from the server); bcrypt or argon2
packages (a dependency where Node has scrypt); passkeys now (later, beside
passwords).

## 2026-10-05 · The website asks who is signed in once, and lets pages find out the rest

The account provider asks `GET /api/auth/session` once a visit. Pages that
hold a person's work sit inside `RequireSignIn`, which waits for nothing:
the page renders and its own requests find out, and any 401 outside
sign-in's routes makes the API door send `booklife:signed-out`, so the
guard sends the writer to Sign In and back afterwards (`nextPath` takes
only this site's own pages). With no backend at all nothing is guarded and
the pages say the workshop is out of reach, as before. Invite and reset
codes ride after a '#' in their links and are only ever sent in a POST
body. Signing out goes home first, committed at once (`flushSync`), and
only then forgets the account. **Rejected:** a spinner over every page
until the session is known (every page and every page test would wait on
it); the code in the query string (it would reach Vercel's and Render's
logs); a "remember me" box (thirty days is the one answer).

## 2026-10-05 · Show password: one eye, one name, hidden again on submit

Rick asked for a way to see a password while typing it. One component,
`PasswordInput`, serves every password box. Its eye button keeps one name,
"Show password", and says whether it is on with `aria-pressed`, so a
screen reader hears one control with a state. Submitting the form turns it
off first, so the browser still sees a password field and offers to save
it. Spell-check and autocorrect are off on the box, since a shown password
is ordinary text to a browser's spelling service. Edge's own reveal eye is
hidden so there is one eye, not two. **Rejected:** a name that flips
between "Show password" and "Hide password" (a state change announced as a
new control); a "Show" text button (the eye is the familiar mark, and the
name carries the words); leaving the password shown after submitting
(password managers look for a password field).

## 2026-10-06 · Tesni: a cat on the home page's cards, moved by attributes, re-aimed every move

Rick asked for a Siamese cat that chases the pixies and shaped her live.
She lives on the home page only, standing on the top edge of the Workshop
cards and in front of the page there (behind it, in the forest backdrop, the
cards hid her), with clicks passing through. She is away on every load and
only someone signed in can call her, by a "Call Tesni" / "Spray Tesni"
button beside Jot (in the menu sheet on a phone). The chase is pure logic in
`lib/cat.ts` (short moves, the target looked up again before each, the
pounce aimed where the pixie will be), so it is tested without a browser;
the component only reads positions and writes SVG attributes, never a style,
which keeps the Content-Security-Policy's `style-src 'self'`. She catches a
pixie by moving the forest's `data-hold` group around it and its clearing,
and always puts it back. **Rejected:** a CSS-only cat on a fixed path (it
could not go after the pixies); `element.style` or inline styles for the
motion (against the CSP's spirit, and the site has none); a canvas (another
drawing system beside the forest's SVG); remembering whether she was called
(Rick: off on every load).

## 2026-10-06 · The throwaway-database browser check retired: real use covered it

Step 23 left one check open: the website signing up, inviting and joining
in a real browser against the real backend, on a throwaway database. It was
set up twice and cut short twice. Since then sign-in has run for real on
the live site: Natahlia set up the workshop, Sabrina and Rick joined by her
invite links and signed in, in their own browsers. That is the journey the
check was for, against the hosted backend rather than a local one, so the
check is retired, not run (Rick, 2026-10-06). What real use does not show
stays open as its own list: the cookie's attributes through Vercel's
rewrite, a 10 MB upload, a picture's headers, the preview under the live
CSP, each needing someone signed in. **Rejected:** running it anyway (a
second database, backend and site set up to re-prove what three people
already did).

## 2026-10-06 · The manuscript downloads as a file made in the browser, as .txt or .md

Step 27, chosen in the session after Rick's "go on without me". The book is
read through one new route, `GET /api/stories/:id/manuscript/prose`, and
the file is made on the page by pure functions, then handed to the browser
as a Blob. It holds the book as a reader would have it: the title, the
chapter headings the editor shows, the prose, `* * *` between scenes; no
scene titles or outline. Plain text, with a UTF-8 byte-order mark so Word
and Notepad open it without asking, and Markdown, escaped so that prose can
only read back as prose, leaving asterisks and underscores alone (plain
text's own way of writing emphasis). `marked` (MIT) joined the frontend's
dev dependencies so the tests can read the Markdown back with a real
parser; the site never loads it. **Rejected:** making the file on the
server and sending it with `Content-Disposition` (a refusal would arrive as
a broken download instead of a message on the page); a request per scene
(hundreds for a novel); .docx (a library and a format to follow; a later
step if wanted, and Markdown already opens in Pandoc); scene titles in the
file (the writer's labels, not the book's words); a byline or a word count
on a title page (the account's name may not be the pen name); escaping
every asterisk (a writer's *emphasis* would come out as stars).

## 2026-10-06 · The binder: the book down the left of the editor, as Scrivener's

Step 28a, at Rick's request after looking at Scrivener ("the chapters and
such on the left", scenes as "separate little books you open and type
in"). The rail now holds the book between its parts and its counts: every
chapter, opened or closed, its scenes as links to the writing page, the
one being written marked (`aria-current="page"`; the Manuscript part says
`true` meanwhile, so the page has one current place). A scene can be added
to any chapter from there and opens at once; a chapter can be added. The
tree is the manuscript the shell already loaded, so the binder never
fetches. On a phone it is a drawer from a "Chapters and scenes" button,
closed by any move. On a wide screen the rail stays in view and only the
binder scrolls, so the counts are never pushed away. **Rejected:** dragging
in the binder (the corkboard and the manuscript move scenes); remembering
which chapters were closed between visits (it lasts while the editor is
open); the binder as its own page.

## 2026-10-06 · The outline becomes a corkboard, its cards carried with dnd-kit

Step 28b and 28c, the other half of Rick's Scrivener request ("a planning
corkboard for the outlining"). The corkboard takes the outline's place and
address (`/corkboard`; `/outline` redirects): a card per scene, pinned to
cork under its chapter, numbered through the book, its pin and edge
coloured by whose eyes it is seen through. A card is carried by its handle
with a mouse, a finger or the keyboard, and a drop in another chapter moves
the scene there before that chapter's order is set. "By point of view"
(Scrivener's arrange-by-label) lays the cards out a row per member of the
cast; a drop in another row changes the scene's point of view, the book's
order kept. A colour follows when a character joined the cast, so adding
one never repaints the others; the rows follow the cast's own order.
dnd-kit (`@dnd-kit/core`, `sortable`, `utilities`, MIT, no dependencies but
`tslib`) does the carrying: it moves cards with React's `style` (set through
the CSSOM, which the site's policy allows, as the Goals chart already did)
and injects no style sheet; a browser journey proves it under the live
policy. Screen readers hear scene names, never ids. Rick approved installing
it ("yes all this makes sense"). **Rejected:** a freeform board of cards
anywhere (positions to store, and hard by keyboard or on a phone); native
HTML5 drag and drop (no touch, no keyboard); the corkboard beside the
outline (two views of the same cards); colour by tension (point of view
was the choice); status stamps and Scrivenings (later, if wanted; status
needs a migration).

## 2026-10-06 · A scene's status: five fixed words in the database, stamped on its card

Step 29a, one of "the 2 changes that need a db change" Rick asked for from
the Scrivener list. V11 adds `scenes.status`: to do, in progress, first
draft, revised or done, or NULL for no status yet. The five words are a
CHECK in Postgres and an enum in zod, so nothing else can be stored; the
page shows them in title case. A status is set in the scene's details form
(on the corkboard's card and under the writing page) and shown as a rubber
stamp at the foot of the card, one ink per status, all well above 4.5:1 on
the card. The migration went to Neon on Rick's words before the code left
its branch. **Rejected:** statuses the writer defines, as Scrivener allows
(a table and an editor for a handful of words); the stamp in the binder
too (kept to the cards, as the plan said and Rick did not overrule);
filtering the corkboard by status (not asked for).

## 2026-10-06 · A chapter read as one: one sheet, each scene still its own box

Step 29b, Scrivener's Scrivenings, at Rick's request. `/stories/:id/chapters/:chapterId`
shows a chapter's scenes one after another with a scene break between,
each in a box as tall as its words that saves itself with the writing
page's autosave, now one hook (`useSceneAutosave`) for both. The prose is
fetched scene by scene (`GET /api/scenes/:id`, the route the writing page
uses) and only for scenes new to the page, so no save ever reloads what is
being typed. The way in is "Read as one" on the manuscript's chapter card
and a book icon on the binder's chapter row. **Rejected:** one text for the
whole chapter (where one scene ends and the next begins would be a guess,
and a save would touch every scene); a new backend route for a chapter's
prose (no migration, no backend change, and a chapter is a handful of
requests); editing titles and outlines there (the writing page, one link
away, keeps them); the whole book as one page (a long book would be one
very long form).

## 2026-10-07 · Firefox and Safari's engine: by hand in Docker, with reduced motion

Step 30. The browser journeys run in Firefox and WebKit through
`npm run e2e:browsers`: Microsoft's Playwright image on Docker's Linux,
before a release rather than on every push, with reduced motion asked for
and twice Chromium's time budget. Headless and without a graphics card,
both paint the moving forest at a frame or two a second, and every click
waits on a frame; reduced motion is a mode the site already offers its
readers, and the journeys about motion ask for it back. **Rejected:**
running them with motion (timeouts everywhere, nothing learned about the
site); hiding the forest in the tests (a stylesheet the Content-Security-
Policy under test would refuse, and not a mode any reader can choose);
WebKit's Windows build (1.5 s a frame even with nothing moving); CI on
every push (about ten minutes of the private repository's free minutes
each time, and a 3.5 GB image). Whether a real iPhone, Mac or Firefox moves
the forest smoothly is for a real device to say.

## 2026-10-18 · Characters belong to the writer; a story is optional; the sketch is seven prompts

Step 31, at Rick's request: characters as a thing of their own, viewable
apart from their stories, character ideas allowed outside any story, and a
character sketch section. Migration V12 lets `characters.story_id` be NULL
(a character with no story is a sketch), adds seven sketch columns with
empty defaults (`tagline`, `appearance`, `voice`, `wants`, `fears`,
`wound`, `secret`) and names the story key; no existing row changes, and the
change is reversible (drop the columns, set NOT NULL back once no row is
empty). Nothing else moved: a scene's point of view, a tie and a picture
still reference `(id, story_id, account_id)`, so a sketch can be none of
them and a character who is one cannot leave their story until untied;
Postgres refuses the move and the API says which table held them. On the
website `/characters` lists everyone (sketches first, then each story's cast)
and a profile has an address of its own. **Rejected:** a separate
`sketches` table (a sketch is a character before its story, not another
kind of thing; one table keeps the profile, the ties and the pictures
working the day a sketch is placed); a JSONB column for the prompts (the
schema's rule is a checked, bounded column per field); keeping the cast when
a story is deleted (V1's cascade stays; a writer who wants to keep someone
takes them out first; flagged for Rick); a sketch picker on the story page
(one more request on every story page; the profile's story picker does the
same job); a 409 for a refused move (the API's refusals are 400s with
issues, and the page shows them the same way).

## 2026-10-18 · A deleted story keeps its cast as sketches, and asks

Step 32, Rick's follow-up to step 31 ("should prompt the user to see which
but should be an available option"). Migration V13 changes the story key on
`characters` from `ON DELETE CASCADE` to `ON DELETE SET NULL (story_id)`, so
the database's own default is to keep: a deleted story's characters become
sketches, with their profiles and sketch prompts intact, while everything
that was the story's (chapters, scenes, beats, pictures, ties, points of
view) goes as before. The delete dialog asks, with "keep them as sketches"
chosen by default; "delete them too" sends `?characters=delete`, and the
API deletes the cast first in the same statement. No row changes when V13
runs, and it is reversible. This reverses the 2026-10-18 entry above that
kept V1's cascade; Rick decided. **Rejected:** a two-statement transaction
for the delete path (the codebase has none; one statement with a
data-modifying CTE does it, proven on a real Postgres with a point of
view, a tie and a picture in place); a body on the DELETE request (a query
string is what the list route uses, and the one door in `lib/api.ts` sends
none for a DELETE); asking only when the story has a cast (the page would
need the count before the dialog opens; the choice is harmless when there
is no one, and the words say so).

## 2026-10-18 · Lighter on the database: a cheap health check, backoff, drafts in the browser

Step 33, at Rick's request, after measuring. The health check that Render
probes every few seconds no longer touches Postgres; the deep check moved
behind `?database=true`. The pool waits 15 s for a connection so a cold
Neon start is waited for rather than failed. Expired sessions and spent
invites are pruned at sign-in, never on a clock. The writing page's
autosave keeps the unsaved title and prose in `localStorage` until the
server confirms them, retries a passing failure after 5, 15 and 45 seconds
and then once a minute, never retries a refusal unasked, and offers unsaved
words back on the next visit. **Rejected:** a keep-alive or warm-up ping
(the opposite of the goal; Neon sleeping is the free tier working); an
uptime monitor (same); moving pictures out of Postgres now (a bucket needs
an account and a migration of the bytes, and the 0.5 GB holds about a
thousand pictures; flagged, `storage_key` ready); a `beforeunload` prompt
when words are pending (Playwright dismisses it and stops the navigation,
and the draft in the browser covers the loss it would warn about); a
service worker or IndexedDB for the drafts (a title and a body per scene fit
`localStorage`, which needs no registration and no schema); treating every
500 on a page as "out of reach" with the auto-retry notice (the longer
connect timeout removes the common cause, and the pages' tests pin the
server's words on a 500).

## 2026-10-19 · An icon-only button is named on the button, and grouped bumps land one merge each

A button whose only content is an icon carries `aria-label` on the button;
the icon is decorative (no `title`). Until axe-core 4.14 the name was read
from the SVG's `<title>` and every tool agreed; 4.14 stopped reading it, and
a name that depends on how a tool walks an SVG is not a name to rely on.
`Icon.tsx` says so for the next one. **Rejected:** keeping the title and
adding `aria-label` beside it (two names to keep in step); switching
`button-name` off in the tests (the finding is real for a screen reader that
reads as axe does).

Dependabot's grouped branches are merged into `dev` as merge commits, one
per branch, each with `--no-commit` and committed only when `npm run check`
is green, the frontend's also after the Chromium journeys; a fix a bump
needs goes in its own commit before the merge. Where a rule cannot mean
anything in jsdom (no layout: colour contrast, or two landmarks the
stylesheet never shows together), that one test leaves the rule out with
the reason beside it; the browser journeys run axe for real.

A test that fails only when the whole suite runs at full width on this PC
is judged three ways before a bump is blamed (the nine frontend updates,
later the same day): the failing files alone, the same suite with the
previous versions put back (`npm install --no-save`, then `npm ci`), and
the suite on fewer workers. The bump is cleared when the previous versions
fail the same way; the tests are not changed for it in the same breath.
Giving the tests more room (Testing Library's one-second
`asyncUtilTimeout`, Vitest's `maxWorkers`) is a change of its own, decided
by Rick, as `testTimeout` was raised to 15 s for the same reason.
**Rejected:** rerunning until green (says nothing); marking the tests slow
one by one (the set changes each run).

## 2026-10-20 · A setup guide for a second person: fork, then clone the fork

`brain/docs/setup-guide.md` (and the Claude doc "BookLife Setup Guide") is
the long, start-from-nothing version of `local-development.md`, written for
Rick's daughter running BookLife on her own PC with her own accounts. It
recommends a fork of the private repository (after a collaborator
invitation), cloned to `C:\workspace\booklife-webapp` with the original as
`upstream`: her pushes stay in her repository, and Render, Vercel and GitHub
Actions can only attach to a repository she owns. Every command and setting
is read from the code as it stands, and every outside fact (an age rule, a
licence, a free-tier limit) names its source and the date it was read; the
two files a fork must change before hosting are named (`frontend/vercel.json`
and the test that pins its Render address in
`frontend/src/test/security.test.ts`). The guide is kept in two places on
purpose, as the command reference is: when one changes, change the other.
**Rejected:** a plain clone of Rick's repository (her pushes would land in
his, and no host of hers could attach to it); a `VITE_API_BASE_URL` route to
her backend (option B in `backend-hosting-options.md`; the rewrite keeps one
origin and the CSP unchanged); a script that edits the two files for her
(two lines in an editor, and `npm run check` proves them); a repository
`docs/` folder for the guide (the brief's name for it; `brain/docs/` is
where BookLife's guides live, decision of 2026-10-03).

## 2026-10-20 · The unit tests wait five seconds for what they look for

Testing Library's `findBy*` and `waitFor` wait up to five seconds in the
frontend's unit tests (`configure({ asyncUtilTimeout: 5000 })` in
`src/test/setup.ts`), where the default is one. The one-second wait was
failing three or four fetch-then-render tests at random whenever the whole
suite ran at full width on a PC short of memory, on old and new package
versions alike (2026-10-19); the tests were right and the page was merely
late. Five seconds is the patience the browser journeys' `expect()` already
has, inside Vitest's fifteen-second test budget, so the project gains no new
number; a test that truly fails waits five seconds before saying so, and
that is the whole cost. Rick's choice of the three options offered.
**Rejected:** a `maxWorkers` cap in `vite.config.ts` (slows every run, quiet
machine and CI alike, and leaves the wait too short for the next loaded
evening); per-test waits on the tests that failed (the set changed each
run); rerunning on fewer workers when memory is tight (works, but makes a
red check ambiguous).

## 2026-11-01 · Export: one bundle from the API, the files made on the page

An export (step 34) is one `GET /api/export?target=…&id=…` that answers
with everything the target holds as JSON (a story with its chapters, scenes
and prose, cast, ties, beats, notes, pictures without their bytes, and its
world; every story; one character; everyone; or the whole workshop with its
worlds, notebook and goals), read by a feature of its own with one static,
parameterised query per table and no page limit. The website turns the
bundle into plain-text or Markdown files (`lib/export-files.ts`, pure), one
per scene, character, note and entry, with the book as one file and
`booklife.json` holding the bundle itself, and packs them as a zip on the
page with fflate (MIT, no dependencies; `references/fflate.md`), handed to
the browser as the manuscript download is. One character is one file, not a
zip. File and folder names come from one cleaner (`safeFileName` for titles,
which are shown in title case, `cleanFileName` for names kept as typed) and
are made unique within their folder without regard to case. Every zip,
whatever it is of, also carries the notes tied to no story under
`Notebook/` (Rick, the same evening: "any and all jots or notes exported";
a jot made outside a story is the easiest thing to lose), and pictures stay
a list rather than files ("dont worry about pictures").
**Rejected:** the page assembling an export from the existing routes (a
dozen to hundreds of requests to a sleeping Render and Neon, and the
notebook's 200-note page would cut a dump short); the API writing the zip
(the API stays JSON-only, and step 27 settled that a file is made in the
browser and nothing leaves the site but one request); a hand-written
store-only zip writer (about a hundred lines to maintain for no
compression); the pictures' bytes in the zip for now (the API door returns
JSON only, a picture can be 10 MB, and a list of them is in the export; a
follow-up if wanted); a transaction around the dozen reads (one writer at a
keyboard cannot change a story between two of them; the README says so).

## 2026-11-03 · A birthday greeting: whose by a fingerprint, confetti by hand, the tune from oscillators

Natahlia's birthday greeting (step 35) is a card over everything, confetti
and the tune, for the account whose email the content names, on 3 November
by the device's own clock, when she signs in or arrives signed in and every
half hour while she stays. The content holds a SHA-256 of her address, not
the address: the site's JavaScript is public on Vercel, and the page can
hash whoever is signed in and compare. The confetti is a hundred lines of
pure logic (`lib/confetti.ts`) drawn on a canvas, the way Tesni is done; the
sound is the Web Audio API making a pop from noise and Happy Birthday from
triangle oscillators (`lib/fanfare.ts`), the melody public domain
(`references/happy-birthday.md`). A browser plays Web Audio only after a
click or a key, so the greeting plays at once after signing in and at the
first click or key otherwise, the Hooray button included.
**Rejected:** canvas-confetti (it makes a worker from a `blob:` address,
which the site's policy refuses and would log on every showing; a
dependency for a hundred lines); an audio file (bytes to ship, and nothing
free to make it with); the address in plain in the content (public
JavaScript); matching by account id (it would take a read of Neon on Rick's
word to learn it, and an email is what Rick knows); a birthday column on
`accounts` with a form on the Family page (a migration and a form for one
birthday; the content list can hold the family's, and the column is the
step to take if birthdays should become the owner's to set); the tune
stopping when Hooray is pressed (if the browser held the sound back, Hooray
would be the click that starts it); a time step unclamped at 50 ms a frame
(a tab back from the background would jump, and a frame-count test would
pass a whole volley in one frame).
