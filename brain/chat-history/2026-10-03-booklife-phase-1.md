# 2026-10-03 · BookLife phase 1: from an empty folder to a checked, pushed repo

**Where it started:** "we are starting booklife project". The folder held
`brain/architecture/claude-design.md` and two empty app folders. Rick's
brief (`C:\workspace\BookLife.txt`) asked for a plan first and approval
before every step, and the whole day ran that way.

## Done

Steps 1–8 of the plan, each approved by Rick, each verified before its
commit, all on `dev` and pushed to `traveller66/booklife-webapp` (private).

- **Step 1–3** `b1e4330`, `c4d0926`: brain folders renamed to SpaceLife's
  names; git with `main` and `dev`; `.gitattributes` (LF everywhere),
  `package.json` shortcuts, `docker-compose.yml` (Postgres 17 on **5434**,
  Flyway), README, CLAUDE.md, Prettier at the root.
- **Step 4** `7af9fb4`, `058b40e`: the website. Home, About, six tool
  placeholders, Not Found; every word in `content/site.ts`; fonts bundled.
  The backdrop went through three versions at Rick's direction (butterfly
  garden → painted redwood forest → **photographs**): two Unsplash redwood
  photos (Zetong Li, licence in `brain/references/images.md`), shrunk by
  `tools/images/optimise.mjs`, under a blue wash, with SVG mist, pixie
  lights and eight butterflies of six species, three of them blues in the
  band phones see, every animation started at a random phase per load.
  83 tests, coverage 100% lines; axe-core on every page; strict CSP and
  HSTS in `vercel.json`, asserted by tests.
- **Step 5** `a0490f2`: the backend. `GET /api/health`; a proxy that
  rate-limits, answers CORS for the website only, and sets nine security
  headers on every response; guards ready for the first write route;
  `eslint-plugin-security` with warnings fatal; a SQL-hygiene test. 82
  tests, 100% lines, 97% branches. Verified live with curl and a
  150-request burst.
- **Step 6** `a715a14`: migration V1, seven tables (accounts, worlds,
  world_entries, stories, characters, art_assets, announcements), random
  UUID ids, `updated_at` trigger, composite foreign keys carrying
  `account_id`, the local account seeded. 13 schema tests against the
  Docker Postgres; they caught a real bug (composite `SET NULL` nulling
  `account_id`) before V1 was committed.
- **Step 7–8** `7762562`: the brain (overview, decision log, references,
  seven guides, this template) and CI (six jobs incl. a real Postgres for
  the schema tests, npm audit, gitleaks, Semgrep), the optional Actions
  deploy to Vercel gated on a repository variable, Dependabot. `sharp`
  upgraded past a high advisory the audit found.

## Decided

Fourteen entries in `../architecture/decision-log.md`. The ones that shape
everything after: tests from the first file with an 85% floor ("testing for
everything", "85% coverage at a min across the board"); security tested
not assumed ("as much security testing as possible"); no AI at runtime;
nothing leaves the site (fonts and photos bundled, CSP `'self'`); UUID ids;
worlds apart from stories with one nested `world_entries` table; composite
foreign keys; Semgrep not CodeQL because the repo is private.

## Verified

- Every step's section in `../architecture/build-log.md` lists exactly what
  was run. Headlines: `npm run check` green in both apps (83 + 82 unit
  tests, all four coverage measures above 85%); 14 integration tests
  against the real Docker Postgres 17 (schema + health); both production
  builds; the site in Claude's browser pane at phone and desktop width with
  no console errors, wing-fold geometry and random phases measured in the
  browser; the API live with curl (headers, CORS, 429s); locally before the
  push: `npm audit` clean in all three folders, gitleaks clean over seven
  commits, Semgrep 0 findings over 111 rules.
- Rick saw the site at each backdrop version and approved the photographs,
  the realistic butterflies, and the three blues.

## Not verified

- ~~The first CI run on GitHub.~~ Seen afterwards in Rick's screenshot:
  run #1 for `7762562`, all six jobs green, 1 m 22 s. Recorded in the build
  log, step 8.
- Vercel: no project exists yet; `vercel.json` and the deploy workflow are
  untested on Vercel itself.
- The site on a real phone, in Safari and Firefox; the desktop Workshop
  drop-down by hand; `next start` on the standalone output; V1 on Neon.
- `brain/docs/*`: written from SpaceLife's guides, which Rick has used, but
  the BookLife-specific commands in them were not all re-run after writing
  (the ones in local-development.md were, through the day's work).

## Open / next

1. ~~Look at the Actions tab; set the default branch or merge.~~ Done: CI green,
   `dev` fast-forwarded into `main` as the phase 1 release (`78d9f2d`).
2. ~~Step 9: Playwright browser journeys.~~ Done: 26 journeys on phone and
   desktop against the production build, axe with real colour contrast
   (which found and fixed two low-contrast tokens), a seventh CI job.
   Seen green on GitHub: run #8, all seven jobs.
3. **Dependabot:** its first three PRs are red for reasons now fixed on
   `dev` (majors ignored; `pull-requests: read` for gitleaks). Close the
   three PRs on GitHub if Dependabot does not close them itself on Monday.
4. ~~Vercel.~~ Done: Rick imported the repo; the site is live at
   https://booklife-webapp.vercel.app, verified from outside with curl
   (headers, routes, assets) and the 26 Playwright journeys (build log,
   step 10). `main` was fast-forwarded to `335cd38` before the import.
5. **Phase 2:** My Stories first (`brain/docs/end-to-end-process.md`,
   step 12). The feature-folder contract is in
   `backend/src/server/features/README.md`.
6. Small things seen and left: `claude-design.md` still says "church
   website" (deliberately untouched); the Vite dev server Rick started is
   still serving 5174; `backend/.env.local` exists with the local URL.
