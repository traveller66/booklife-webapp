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
