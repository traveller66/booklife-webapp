# BookLife build log

What was created at each step, why, and how the pieces connect. One section
per step, newest at the bottom. Diagrams are Mermaid: GitHub, VS Code and most
Markdown viewers draw them. Anything marked *future* is planned, not built.

If you are new to the project, read the **System map** first, then skim the
steps. If you are continuing the build, add a section for your step before you
finish, and correct any diagram your work made untrue.

---

## System map

BookLife is a monorepo with two apps and a database. Rick's PC runs all three
while they are built; since go-live (step 20) the same code also runs on free
hosting: the website on Vercel, the API on Render, the database on Neon. The
code's shape did not change to get there.

```mermaid
flowchart LR
  subgraph browser["Browser (phone first)"]
    ui["React app<br/>frontend/"]
  end

  subgraph pc["Rick's PC (building)"]
    vite["Vite dev server<br/>:5174"]
    api["Next.js API<br/>backend/ :8457"]
    pg[("Postgres 17<br/>Docker :5434")]
    fw["Flyway<br/>Docker, runs once"]
  end

  subgraph hosted["Free hosting (live since step 20)"]
    vercel["Vercel<br/>static site"]
    nodehost["Render<br/>booklife-api"]
    pghost[("Neon<br/>Postgres 17")]
  end

  ui -- "GET /…, /api/…" --> vite
  vite -- "proxy /api → :8457" --> api
  api -- "SQL" --> pg
  fw -- "V1, V2, … .sql" --> pg

  vercel -- "serves build of frontend/" --> browser
  vercel -- "rewrite /api/…" --> nodehost
  nodehost -- "same backend/ code, SQL" --> pghost
  fw -- "same .sql files, Neon first" --> pghost
```

**Rules the diagram encodes**

- The website never talks to Postgres. Only the API does.
- Flyway is the only thing that creates or changes tables. The API only reads
  and writes rows.
- The same `.sql` files build the local database and the hosted one; a new
  migration runs on Neon before the code that needs it reaches `main`.
- The website only ever calls its own `/api/…`: Vite forwards it on the PC,
  Vercel rewrites it to Render on the live site.

### Repository layout

```mermaid
flowchart TB
  root["booklife-webapp/"]
  root --> fe["frontend/ — React + Vite + TypeScript"]
  root --> be["backend/ — Next.js route handlers"]
  root --> brain["brain/ — everything written down"]
  root --> gh[".github/workflows/ — CI and deploy (step 8)"]
  root --> compose["docker-compose.yml — Postgres + Flyway"]
  root --> pkg["package.json — shortcut scripts only"]

  fe --> fesrc["src/content/site.ts — all words and navigation<br/>src/styles/tokens.css — all colours and sizes<br/>src/components, src/pages, src/router.tsx"]
  be --> bedb["db/migration/ — V1__init.sql, V2__…"]
  be --> besrc["src/app/api/ — HTTP only<br/>src/server/features/ — services and repositories"]
  brain --> arch["architecture/ — overview, this log, decisions, claude-design"]
  brain --> refs["references/ — dated external facts"]
  brain --> docs["docs/ — how-to guides (step 7)"]
  brain --> hist["chat-history/ — one summary per session"]
```

---

## Step 1 · Session moved into the project, brain folder tidied

**Created / changed**

| Path | What |
| --- | --- |
| `brain/chat-history/` | renamed from `chat_history` |
| `brain/references/` | renamed from `reference docs` |

**Why.** The two folders now read the same as SpaceLife's, so habits and
guides transfer between the projects. `claude-design.md` was left exactly as
it was, as the brief asked.

---

## Step 2 · Git repository and branches

**Created**

| Path | What |
| --- | --- |
| `.git/` | the repository; Rick ran `git init`, Claude pointed HEAD at `main` |
| `.gitignore` | Node, Next.js, Java, database dumps, IDE and OS files; every `.env*` except `.env.example` |
| branch `main` | one commit: the brain folder and `.gitignore` |
| branch `dev` | where day-to-day work happens |

**How the branches flow.** Work lands on `dev`. When a set of changes is stable
it is merged into `main`, and `main` is what Vercel publishes (step 8).

```mermaid
gitGraph
  commit id: "initial"
  branch dev
  checkout dev
  commit id: "root files"
  commit id: "frontend"
  commit id: "backend"
  checkout main
  merge dev id: "release 0.1"
  checkout dev
  commit id: "next feature"
```

**Decision.** Rick's Git defaults to a branch called `master`. HEAD was
repointed to `main` before the first commit, so no `master` ever existed.

**On GitHub** (2026-10-03, after step 5): Rick created the empty repository
`traveller66/booklife-webapp` (private) and both branches were pushed over
HTTPS with his stored Git credentials. `main` is GitHub's default branch.
It held only the initial commit until steps 1–8 were green in CI, when
`dev` was fast-forwarded into it as the phase 1 release (`78d9f2d`,
2026-10-03); `dev` carries the work from here on. Being private
means step 8 uses Semgrep's open-source rules rather than CodeQL, which
GitHub offers free only on public repositories.

---

## Step 3 · Root files

**Created**

| Path | What |
| --- | --- |
| `.gitattributes` | text files stored and checked out as LF; `.bat`/`.cmd`/`.ps1` stay CRLF; images are binary. Also `core.autocrlf=false` in this repo only. |
| `package.json` | shortcut scripts (`npm run dev:frontend`, `db:up`, `check`, …). No dependencies of its own. |
| `docker-compose.yml` | Postgres 17 and Flyway. Project name `booklife`, data in volume `booklife-pgdata`. |
| `README.md` | what the repo is, folder layout, quick start, guide table |
| `CLAUDE.md` | working agreements for Claude: build side by side with Rick, no AI at runtime, free tier only, Flyway owns the schema, ports |

**Ports.** A Windows PostgreSQL owns 5432 and SpaceLife's Docker Postgres owns
5433, so BookLife takes 5434. The API takes 8457 and the website 5174, one
above SpaceLife's, so both projects can run at the same time.

**What `npm run db:up` does**

```mermaid
sequenceDiagram
  participant You
  participant Compose as docker compose
  participant PG as Postgres container
  participant FW as Flyway container
  You->>Compose: npm run db:up
  Compose->>PG: start postgres:17-alpine (port 5434 → 5432)
  loop every 5 s, up to 12 times
    Compose->>PG: pg_isready?
  end
  PG-->>Compose: healthy
  Compose->>FW: start flyway/flyway:11 with backend/db/migration mounted
  FW->>PG: read flyway_schema_history
  FW->>PG: apply each V*.sql not yet recorded
  FW-->>Compose: exit 0 (container stops; the database keeps running)
```

**Why Flyway in Docker.** The image carries its own Java, so no JDK is
installed on the PC. The brief listed Java 21 as a prerequisite; it isn't one.

**Line endings.** Git for Windows is set to convert LF to CRLF on checkout
system-wide. `.gitattributes` overrides that per repository so every machine,
including Linux CI runners and Docker, sees byte-identical files.

---

## Step 4 · Frontend: the phase 1 website

**Created**

| Path | What |
| --- | --- |
| `frontend/package.json` | React 19, react-router 7, Vite 7, TypeScript 5.9, ESLint 9 (+ jsx-a11y), Vitest 5 with Testing Library, v8 coverage and axe-core, two `@fontsource-variable` typefaces. Scripts: `dev`, `build`, `typecheck`, `lint`, `test` (with coverage), `test:watch`, `check` (all three). |
| `frontend/vite.config.ts` | dev server on 5174 (strict), `/api` proxied to `:8457`, Vitest in jsdom with `src/test/setup.ts`, coverage thresholds at 85% |
| `frontend/tsconfig*.json` | strict TypeScript, bundler resolution, `verbatimModuleSyntax`, no unused locals |
| `frontend/eslint.config.js` | flat config: JS recommended, typescript-eslint, react-hooks, react-refresh, jsx-a11y |
| `frontend/vercel.json` | every path serves `index.html` (client-side routing) plus seven security headers, including a Content-Security-Policy that allows only the site itself |
| `frontend/index.html` | viewport, theme colour, description, favicon, the root div. No external requests. |
| `frontend/public/favicon.svg` | a blue butterfly |
| `frontend/src/main.tsx` | imports the fonts, tokens and global styles; mounts the router |
| `frontend/src/router.tsx` | the route table (exported for tests) and the browser router |
| `frontend/src/content/site.ts` | **every word on the site**: name, tagline and promise, navigation, the six tools, the 23-item roadmap by stage, home and about copy |
| `frontend/src/content/icons.ts` | the icon paths as data, so the Icon component and its test iterate the same list |
| `frontend/src/styles/tokens.css` | the forest palette (misty sky blues, blue ink, moss, petal, honey, violet), two typefaces, fluid type scale, radii, spacing |
| `frontend/src/styles/global.css` | resets, headings, links, focus rings, reduced-motion, and utilities: `.container`, `.card`, `.btn`, `.pill`, `.eyebrow`, `.mist` (a soft pocket of light behind text that sits straight on the forest) |
| `frontend/src/components/AppShell` | the frame: sticky header, desktop nav with a native `<details>` drop-down for the tools, phone `<dialog>` menu sheet, footer, skip link; closes the sheet and scrolls to top on every navigation |
| `frontend/src/components/ForestBackdrop` | the scene behind every page: a **photograph** of redwoods in mist (tall one for phones, wide one for desktops, both by Zetong Li, served from `/forest/` as AVIF and WebP at three widths each, with an inlined blurred placeholder), a blue wash for tone and contrast, and an SVG layer on top: two drifting mist bands, 17 pixie lights that rise and fade, eight butterflies of six species: three blues (morpho, azure, indigo) always inside the band phones can see, plus hazel, autumn amber and maple crimson, each with its own heading, size and wing-beat tempo. Fixed, bottom-anchored, decorative only. |
| `frontend/src/content/forest-images.ts` | **generated** by `npm run images`: every photo file with its width and byte size, the placeholders, the photographer credits |
| `frontend/public/forest/` | the twelve photo files, 68–305 kB each |
| `frontend/src/lib/animation.ts` | `scatterAnimationPhases()`: starts every animation in the scene at a random point on each page load, a butterfly's two wings sharing one, through the Web Animations API (inline styles are forbidden by the CSP) |
| `tools/images/optimise.mjs` | shrinks the originals in git-ignored `tools/images/originals/` into `public/forest/` and writes `forest-images.ts`; uses `sharp` (libvips), installed at the root |
| `brain/references/images.md` | the Unsplash licence, the two photos with credits and links, how they are prepared |
| `frontend/src/components/Icon` | 15 line icons on a 24-unit grid, referenced by name from `site.ts` |
| `frontend/src/components/BrandMark` | the butterfly logo |
| `frontend/src/components/ToolCard` | one tool on the home grid: icon, name, tagline, status pill |
| `frontend/src/pages/HomePage` | hero, the six tool cards, the Plant · Tend · Bloom journey, a quote and the promise |
| `frontend/src/pages/AboutPage` | why BookLife, then the roadmap: five stages, 23 tools, linked when a page exists |
| `frontend/src/pages/ToolPage` | one component for `/stories`, `/characters`, `/art`, `/rhymes`, `/goals`, `/notebook`: stage, name, tagline, "Coming in phase 2", summary, features |
| `frontend/src/pages/NotFoundPage` | "This page has fluttered off." |
| `frontend/src/**/*.test.ts(x)` | 15 test files, 82 tests: see **Testing and security** below |
| `frontend/src/test/` | `setup.ts` (jest-dom matchers, `<dialog>` and `scrollTo` shims for jsdom), `render.tsx` (renders the whole site at an address), `a11y.test.tsx`, `security.test.ts` |
| `.prettierrc`, `.prettierignore` | one formatter for the whole repo; `npm run format` and `format:check` at the root |
| `.claude/launch.json` | lets Claude's browser pane start the frontend for visual checks |

**Three choices made deliberately better than SpaceLife**

1. **Fonts ship with the app.** `@fontsource-variable/fraunces` (with the
   optical-size axis) and `@fontsource-variable/nunito` are bundled by Vite.
   No request to Google Fonts, so the site works offline and leaks no
   visitor IP. SpaceLife loads its fonts from Google.
2. **Tests from day one.** Vitest with Testing Library runs in `npm run check`.
   SpaceLife never got tests and carried that as debt.
3. **Prettier at the root.** Every file is formatted the same way whoever
   edits it.

**Design decisions**

- **The backdrop went through three versions in one day**, each at Rick's
  direction: a flat butterfly garden (round tree blobs, five-petal flowers),
  then "less cartoony, more redwood pixie forest" as a painted SVG scene
  (trunks fading into light, mist, rays), then "actual images". The final
  version is a photograph with the atmosphere layered on top. Two photos,
  because a phone screen is tall and a desktop screen is wide and one crop
  can't serve both; the same photographer and light so they read as one
  place. The wide photo has a hiker in the middle distance; on desktop the
  hero copy and the wash sit over him.
- The photos ship with the site and are served from the same origin, so the
  strict Content-Security-Policy holds and nothing is fetched from Unsplash
  at run time. `<picture>` chooses by orientation and format; `index.html`
  preloads the right AVIF before the script runs; a 24-pixel blurred copy
  is inlined so something paints at once. Portrait screens get a lighter
  wash and less floor mist, because the whole tall photo is in view there.
- Text blocks that sit straight on the photo get a `.mist` pocket so a dark
  trunk behind them never costs contrast.
- After the site went live Rick found the photo "a little too washed and
  bright". The blue wash was thinned (top-to-bottom alphas 0.62/0.40/0.42/
  0.66 → 0.42/0.22/0.24/0.46 on desktop, similarly on phones) and the two
  SVG mist bands with it, so the trunks, rays and ferns carry more depth;
  the `.mist` pockets behind text were widened and firmed at the centre so
  readability did not pay for it. Checked in the browser at both sizes and
  with the journeys.
- **Butterflies.** Rick: "the butterfly wing beat wrong they all go in the
  same direction", then "make them more real", "a couple diff colors like
  hazel or fall colors", "flap pattern start at random intervals". The wings
  are drawn after a blue morpho (forewing with scalloped edge, lobed
  hindwing, dark margin with pale spots, veins), coloured per species by a
  radial gradient. The fold is a scaleX about the body line, measured in
  the browser to be symmetric; the beat is a burst of three flaps then a
  glide; each butterfly has its own tempo (2.2–3.8 s), heading and size;
  Rick then asked for "at least 3 (different shades) blue butterflies", so
  three blues (morpho, azure, indigo) sit in the band phones can see;
  and on every page load `scatterAnimationPhases()` starts every animation
  at a random point, so nothing beats in lockstep and no two loads match.
- Motion is small and slow (38–50 s butterfly loops, 11–17 s light drifts,
  48 s mist) and stops entirely under `prefers-reduced-motion`.
- The phone menu is a native `<dialog>`: focus trapping, Escape to close and
  the dimmed backdrop come from the browser, not from code.
- Every tool page is one component reading `site.ts`. Phase 2 replaces a
  placeholder with the real tool without changing its address.

**Testing and security** (Rick: "testing for everything, and as much
security testing as possible"; coverage floor 85%)

| What | Where | Tests |
| --- | --- | --- |
| Content integrity | `content/site.test.ts` | slugs unique and URL-safe, no slug shadows a page, roadmap links resolve, every tool is on the roadmap, 23 in all |
| Routes | `router.test.ts` | one root layout, pages in order, catch-all last, no tool can shadow a named page |
| Icon, BrandMark | `components/*.test.tsx` | every icon draws, decorative vs. named (`role=img` + title), sizes, attributes pass through |
| ToolCard | `components/ToolCard.test.tsx` | link and text, all three status labels and colours, content can never inject markup |
| ForestBackdrop | `components/ForestBackdrop.test.tsx` | hidden from assistive tech, empty alt text, nothing focusable; tall photo to phones and wide to the rest, AVIF before WebP; every srcset entry and the fallback is a real file; priority fetch and async decode; one inline placeholder per photo; 17 lights, eight butterflies of six species with distinct headings and tempos, each wing using its species' gradient; at least three blue shades inside the phone band (Rick's rule, pinned by a test); lights inside the phone band; random phases shared per butterfly; every filter and gradient declared |
| Forest images | `content/forest-images.test.ts` | one tall and one wide photo, AVIF and WebP at ascending widths, every file on disk at the recorded size and under 320 kB, no stray files, credits present, srcset format |
| Animation phases | `lib/animation.test.ts` | no-op without the Web Animations API, random point per animation scaled to its duration, unknown durations become 0 not NaN, both wings of one butterfly share an offset |
| AppShell | `components/AppShell.test.tsx` | skip link, brand link, header nav complete, current page marked, footer links, sheet opens/closes by button, by backdrop tap (not inside tap), and on navigation with scroll-to-top |
| Pages | `pages/*.test.tsx` | home: headline, CTAs, a card per tool, journey in order, quote; about: paragraphs, stages numbered in order, links vs. Planned pills, every blurb; tool: every tool's full content, placeholder notice, back link, Not Found for bad slugs incl. `__proto__`, `constructor`, case and encoding tricks; not found: copy, way home, never echoes the bad address |
| Accessibility | `test/a11y.test.tsx` | axe-core (WCAG rules) on `/`, `/about`, two tool pages and a 404: zero violations. Colour contrast is excluded (jsdom has no layout) and covered by browser checks. Plus the jsx-a11y lint rules. |
| Hosting headers | `test/security.test.ts` | CSP parsed and asserted directive by directive (self only, no inline, no remote, no framing), HSTS two years with subdomains, nosniff, DENY framing, referrer policy, COOP, permissions policy switches off camera/mic/geolocation/payment/usb; the SPA rewrite |
| The page | `test/security.test.ts` | `index.html` loads nothing from another origin and has no inline script; declares language and viewport; preloads only images that exist, from the site itself |
| The source | `test/security.test.ts` | no `dangerouslySetInnerHTML`, no `eval`/`new Function`/`document.write`, external links carry `noopener`, no network calls in phase 1 |

```mermaid
flowchart LR
  check["npm run check"] --> tsc["tsc -b<br/>types"]
  check --> eslint["eslint<br/>+ react-hooks + jsx-a11y"]
  check --> vitest["vitest run --coverage"]
  vitest --> unit["unit + component tests"]
  vitest --> a11y["axe-core on every page"]
  vitest --> sec["security tests:<br/>headers · page · source"]
  vitest --> cov{"coverage ≥ 85%<br/>lines · branches · functions · statements"}
  cov -- below --> fail["check fails"]
  cov -- at or above --> ok["commit"]
  tsc --> ok
  eslint --> ok
```

**Verified**

- `npm run check` in `frontend/`: typecheck, lint and 82 tests in 15 files
  pass; coverage 100% lines, 100% functions, 98.9% statements, 89.1% branches
  (the uncovered branches are fallbacks no current content reaches).
  `npx vite build` succeeds (fonts as separate subsets; photos copied as-is).
  `npx prettier --check .` passes at the root.
- In the browser, measured rather than eyeballed: the fold leaves each wing
  ending at the body (left wing's right edge = body = right wing's left
  edge); after a load every butterfly's two wing beats share a phase and the
  six phases differ; the phone receives `phone-1080.avif` and the desktop
  `desktop-1280.avif`, both complete.
- In Claude's browser pane (Chromium) against the dev server, at 375 px and
  at desktop width: home, about, a tool page and the menu sheet; the sheet
  closes on navigation; no console errors. Repeated after the forest rebuild.

**Not verified:** a real phone, Safari and Firefox (AVIF and the CSS
`translate` property are supported in current versions of both, not checked here), the
desktop Workshop drop-down (a native `<details>`, not exercised by hand), the
`/#tools` anchor from a tool page's back link, the preload links on a real
network.

### How a page gets on screen

```mermaid
flowchart TB
  html["index.html<br/>loads fonts, mounts #root"] --> main["src/main.tsx<br/>imports tokens.css + global.css<br/>renders RouterProvider"]
  main --> router["src/router.tsx<br/>createBrowserRouter"]
  router --> shell["AppShell<br/>header · menu · footer · forest backdrop<br/>&lt;Outlet/&gt; for the page"]
  shell --> home["HomePage  /"]
  shell --> aboutp["AboutPage  /about"]
  shell --> tool["ToolPage  /:slug<br/>one component, six routes"]
  shell --> nf["NotFoundPage  *"]

  content["content/site.ts<br/>words · nav · tools · roadmap"] -.-> router
  content -.-> shell
  content -.-> home
  content -.-> aboutp
  content -.-> tool
```

The dotted lines are the point of the design: components *read* `site.ts`
and never hard-code text. A redesign, including a Claude Design hand-off,
changes components and CSS; the words stay put.

### Styling layers

```mermaid
flowchart LR
  tokens["tokens.css<br/>--sky-100, --blue-600, --font-display …"] --> global["global.css<br/>resets + utilities use the tokens"]
  tokens --> modules["*.module.css<br/>one file per component, scoped class names"]
  global --> page["rendered page"]
  modules --> page
```

Change a colour once in `tokens.css` and every component follows. Component
styles are CSS Modules, so a class name in `ToolCard.module.css` can never
collide with one in `AppShell.module.css`.

### Routes

| Path | Component | Content source |
| --- | --- | --- |
| `/` | `HomePage` | `home`, `tools` |
| `/about` | `AboutPage` | `about`, `roadmap` |
| `/stories` `/characters` `/art` `/rhymes` `/goals` `/notebook` | `ToolPage` | the matching entry in `tools` |
| anything else | `NotFoundPage` | `site` |

**Phase 1 promise.** No `fetch`, no API calls, no third-party scripts, no
third-party fonts. Every request goes to the site's own files.

---

## Step 5 · Backend: the API skeleton

**Created**

| Path | What |
| --- | --- |
| `backend/package.json` | Next 16, pg, zod, React (Next needs it); TypeScript, ESLint with `eslint-plugin-security`, Vitest with v8 coverage. Scripts: `dev` (port 8457), `build`, `start`, `typecheck`, `lint` (warnings fail), `test` (with coverage), `check`. |
| `backend/next.config.ts` | standalone output, no `X-Powered-By`, Next's generated agent files switched off, the backend folder pinned as the build root |
| `backend/tsconfig.json`, `vitest.config.ts`, `eslint.config.mjs` | strict TypeScript with `noUncheckedIndexedAccess`; Vitest in Node with the `@/` alias and 85% thresholds; the security lint rules |
| `backend/.env.example` | the three settings, all blank: `DATABASE_URL`, `CORS_ALLOWED_ORIGINS`, `RATE_LIMIT_PER_MINUTE`, each explained |
| `backend/db/migration/` | empty until step 6; Flyway still runs and creates its history table |
| `src/app/layout.tsx`, `src/app/page.tsx` | the one page: "The backend is running", with a link to the health check; not indexed |
| `src/app/api/health/route.ts` | `GET /api/health`: 200 `ok` or 503 `degraded`, with the database round-trip time and the latest Flyway version applied |
| `src/proxy.ts` | runs before every `/api` request: rate limit, CORS, security headers, in that order |
| `src/server/config/env.ts` | lazy, validated settings via zod; errors name the setting, never the value; CORS and rate-limit readers that cannot fail because another setting is wrong |
| `src/server/db/pool.ts` | one pg pool on `globalThis`, 5 connections, 5 s connect and 10 s statement timeouts, `closePool()` for tests |
| `src/server/db/health.ts` | the database check, with the error hidden in production |
| `src/server/http/cors.ts` | allow-list matching: exact origins, `*` for one hostname label, never a bare `*` |
| `src/server/http/security-headers.ts` | the nine headers every API response carries |
| `src/server/http/responses.ts` | `ok()` and `problem()`: the only two response shapes, both carrying the headers; `publicMessage()` hides internals in production |
| `src/server/http/guards.ts` | ready for the first write route: `fromOwnSite()` (Sec-Fetch-Site, then Origin, then Referer), `isJsonRequest()`, `readJson()` with a 256 kB limit measured in bytes |
| `src/server/http/rate-limit.ts` | an in-memory token bucket per client address, injectable clock, idle buckets swept |
| `src/server/features/README.md` | the layering contract (schemas, repository, service, route) and the planned feature folders |
| `src/test/setup.ts` | every test starts with no cached settings and none leaking from the developer's shell |

### What happens to a request

```mermaid
sequenceDiagram
  participant B as Browser (website)
  participant P as proxy.ts
  participant R as route.ts
  participant S as service
  participant D as Postgres
  B->>P: GET /api/health  (Origin: website)
  P->>P: rate limit: spend a token for this address
  alt bucket empty
    P-->>B: 429 + Retry-After + CORS + security headers
  else
    P->>P: CORS: origin on the allow-list? add the allow headers
    P->>R: pass through (+ X-RateLimit-Remaining)
    R->>S: checkDatabase()
    S->>D: SELECT 1; latest flyway version
    D-->>S: rows
    S-->>R: { status, latencyMs, schemaVersion }
    R-->>B: ok(...) → JSON + the nine security headers, never cached
  end
  Note over B,P: OPTIONS preflights are answered by the proxy alone<br/>and never count against the limit
```

**Security built in from the first file**

| Threat | Defence | Tested in |
| --- | --- | --- |
| Another website calling the API from a visitor's browser | CORS allow-list; no header at all for strangers; `*` never means everyone | `cors.test.ts`, `proxy.test.ts` |
| Cross-site request forgery, once there are writes | `fromOwnSite()` checks the browser's own Sec-Fetch-Site verdict first | `guards.test.ts` |
| Oversized or non-JSON bodies | declared type and length checked, then the real byte count | `guards.test.ts` |
| Flooding | token bucket per address, 120/min by default, 429 with Retry-After | `rate-limit.test.ts`, `proxy.test.ts`, and live |
| Leaking internals in errors | `publicMessage()` and `describeError()` say only "unavailable" in production | `responses.test.ts`, `health.test.ts` |
| Leaking settings in startup errors | zod issues are reported by name, never by value | `env.test.ts` |
| SQL injection | every query parameterised; `sql-hygiene.test.ts` scans every file that calls `query()` and fails on interpolation, concatenation or hand-escaping | `sql-hygiene.test.ts` |
| Clickjacking, sniffing, caching, referrer leaks, feature abuse | the nine headers on every response, including refusals | `security-headers.test.ts`, every route test |
| Runaway queries and connections | 10 s statement timeout, 5 s connect timeout, 5 connections | `pool.test.ts` |
| Classic Node footguns (eval, unsafe regex, child processes) | `eslint-plugin-security`, warnings fail the lint; the three justified exceptions are commented in place | `npm run lint` |

**Verified**

- `npm run check` in `backend/`: typecheck, lint (zero warnings) and 82
  tests in 12 files pass, one integration file skipped without a database;
  coverage 100% lines, 100% functions, 100% statements, 97.3% branches.
- The integration test against the real Docker Postgres passes with
  `TEST_DATABASE_URL` set.
- `npm run db:up`: Postgres 17 healthy on 5434, Flyway created its history
  table on the empty schema and exited 0.
- `next build` succeeds: `/`, `/_not-found`, `/api/health`, the proxy.
- Live, with `next dev` on 8457 and curl: `GET /api/health` → 200,
  `schemaVersion: null`, all nine security headers, CORS headers for the
  website; a stranger's preflight gets 204 with only `Vary: Origin`; a
  stranger's GET gets no allow header. From one Node process: two sequential
  requests decrement `X-RateLimit-Remaining`; 150 parallel requests → 67
  allowed, 83 refused with `Retry-After: 1`.

**Not verified:** the standalone output actually started with `next start`;
behaviour behind a real reverse proxy (X-Forwarded-For comes from the host);
the rate limiter across more than one server process (by design it is
per-process).

---

## Step 6 · Database: migration V1

**Created**

| Path | What |
| --- | --- |
| `backend/db/migration/V1__init.sql` | seven tables, one trigger function, one seeded row |
| `backend/src/server/db/schema.integration.test.ts` | 13 tests on the schema itself, against a real Postgres |

Rick's answer to the open question: "settings" means **worldbuilding** for a
story: world-level scenes, landscapes, locations, religions, cultures, maps.

### The tables

```mermaid
erDiagram
  accounts ||--o{ worlds : owns
  accounts ||--o{ stories : owns
  accounts ||--o{ characters : owns
  accounts ||--o{ art_assets : owns
  accounts ||--o{ world_entries : owns
  accounts ||--o{ announcements : owns
  worlds ||--o{ stories : "setting of (optional)"
  worlds ||--o{ world_entries : contains
  world_entries ||--o{ world_entries : "parent of (optional)"
  art_assets ||--o{ world_entries : "pictures (optional)"
  stories ||--o{ characters : cast
  stories ||--o{ art_assets : "pictures (optional)"

  accounts {
    uuid id PK
    text display_name
  }
  worlds {
    uuid id PK
    uuid account_id FK
    text name
    text description
    text rules
  }
  world_entries {
    uuid id PK
    uuid account_id FK
    uuid world_id FK
    uuid parent_id FK
    text kind "location landscape scene culture religion history map"
    text name
    text summary
    text body
    uuid art_asset_id FK
  }
  stories {
    uuid id PK
    uuid account_id FK
    uuid world_id FK
    text title
    text kind "novel childrens_book short_story other"
    text status "idea drafting revising finished"
    text synopsis
  }
  characters {
    uuid id PK
    uuid account_id FK
    uuid story_id FK
    text name
    text role "protagonist antagonist supporting minor"
    text traits
    text backstory
    text arc
    text notes
  }
  art_assets {
    uuid id PK
    uuid account_id FK
    uuid story_id FK
    text kind "cover character page map other"
    text title
    text alt_text
    text mime_type
    int byte_size
    text storage_key
    text sha256
  }
  announcements {
    uuid id PK
    uuid account_id FK
    text title
    text body
    timestamptz published_at
  }
```

Every table also carries `created_at` and `updated_at`; a `BEFORE UPDATE`
trigger stamps `updated_at`, so no code path can forget it.

**Decisions**

- **Random UUID ids**, made by Postgres. Counting ids let a stranger probe
  `/stories/8` after seeing `/stories/7`; random ones don't.
- **Worlds stand apart from stories** so one world can hold a series. A
  story points at its world, optionally; a world never points at a story.
- **One `world_entries` table with a `kind`**, nested through `parent_id`,
  rather than a table per kind. The Worldbuilding Toolkit can add kinds by
  widening one checked list, and cross-references stay in one place.
- **Composite foreign keys carry `account_id`**: `(world_id, account_id)`
  must match `worlds (id, account_id)`, and so on for every link. A story
  therefore cannot point at another account's world even if the service
  code has a bug. Postgres enforces the tenancy, not just the app.
- **`ON DELETE SET NULL (column)`**, the Postgres 15+ form that clears only
  the link column. The plain form clears every column in the key, including
  `account_id`, which is `NOT NULL`: the schema test caught exactly that
  on the first run, and V1 was corrected before it was committed or applied
  anywhere but the local Docker database (which was rebuilt from scratch).
- **The local account is seeded by V1** with a fixed id, so phase 1 code has
  an owner for every row without sign-in or configuration.
- Length limits on every text column (titles 200, names 120, bodies up to
  100,000 characters), checked lists for every kind, status and role,
  images limited to 25 MB with a real `image/*` type and a 64-hex SHA-256,
  every foreign key indexed, every owner link cascading.

**Verified**

- `npm run db:migrate`: Flyway applied V1 to the Docker Postgres 17
  (`Successfully applied 1 migration … now at version v1`); `db:info` shows
  it as Success; `\dt` lists the seven tables and Flyway's history.
- The 13 schema tests against that database: Flyway at version 1; exactly
  the seven tables; UUID ids with `gen_random_uuid()`, timestamps and a
  `BEFORE UPDATE` trigger on every table; a non-null cascading
  `account_id` on every table but accounts; the seeded account; the
  trigger overriding a stale `updated_at`; empty and oversized text
  refused; off-list kinds, statuses, roles, a non-image MIME type and a
  bad hash refused; a story, character, asset or entry can never point at
  another account's row; entries nest, a self-parent is refused, deleting
  a parent lifts its children; deleting a world unplaces its stories and
  deleting a picture unlinks its entries, with `account_id` intact; deleting
  an account removes all it owned and nothing else; every foreign key
  column has an index. Plus the health integration test, now seeing
  `schemaVersion: "1"`.
- `npm run check` in `backend/`: unchanged, 82 unit tests, 100% lines.

**Not verified:** the migration on a hosted Postgres (Neon); V1 on a
Postgres older than 15, where `SET NULL (column)` does not exist (the
compose file pins 17, and the hosted choice will match).

---

## Step 7 · The brain: guides, overview, decisions

**Created**

| Path | What |
| --- | --- |
| `brain/README.md` | the map of the folder and the habits that keep it honest |
| `brain/architecture/overview.md` | the pieces, how a request flows, the rules the code follows (present tense) |
| `brain/architecture/decision-log.md` | fourteen entries for the decisions so far, each with what was rejected |
| `brain/references/README.md`, `free-tier-limits.md` | the dated external facts: GitHub Actions minutes, code scanning, Vercel, Render, Neon, Unsplash |
| `brain/chat-history/README.md` | the session-summary template |
| `brain/docs/local-development.md` | what the three programs are, one-time setup, the everyday loop, the database tests, troubleshooting |
| `brain/docs/database-migrations.md` | what a schema and a migration are, how Flyway works, the rules, moving to Neon with Flyway and `pg_dump` |
| `brain/docs/vercel-hosting.md` | what Vercel is, why only the website, step-by-step import, what `vercel.json` does, a custom domain |
| `brain/docs/github-actions-vercel.md` | what CI/CD and Actions are, the six jobs in plain words, Git integration vs. deploying from Actions, the secrets and the switch |
| `brain/docs/backend-hosting-options.md` | why the backend needs a different host, the free options, Render outline, what changes on deploy, the go-live checklist |
| `brain/docs/end-to-end-process.md` | the whole journey as a checklist with phase labels, done items ticked |
| `brain/docs/command-reference.md` | every command on one page |

Each guide explains what a thing is before how to use it, as the brief
asked. The Vercel and backend-hosting guides describe setups that do not
exist yet and say so at the top.

---

## Step 8 · CI: checks, scans and the optional deploy

**Created**

| Path | What |
| --- | --- |
| `.nvmrc` | Node 24 for every runner |
| `.github/workflows/ci.yml` | six parallel jobs on every push to `dev` and `main` and every pull request: format, frontend, backend (with a real Postgres and Flyway), database (the compose file), dependency audit, secrets and code scanning |
| `.github/workflows/deploy-frontend.yml` | checks the frontend, then deploys to Vercel from Actions, but the deploy job runs only when the repository variable `DEPLOY_FRONTEND_FROM_ACTIONS` is `true` |
| `.github/dependabot.yml` | weekly grouped update PRs for the three npm folders and the actions |

### What runs on a push

```mermaid
flowchart LR
  push["push to dev or main<br/>(not brain/ or *.md)"] --> fmt["Format<br/>prettier --check"]
  push --> fe["Frontend<br/>npm ci · check · build"]
  push --> be["Backend<br/>Postgres 17 service → Flyway<br/>build · check incl. schema tests"]
  push --> db["Database<br/>docker compose → Flyway<br/>naming validation"]
  push --> dep["Dependencies<br/>npm audit --audit-level=high ×3"]
  push --> sec["Security<br/>gitleaks (all commits)<br/>Semgrep p/typescript p/react p/nodejs p/secrets"]
  main["push to main<br/>touching frontend/"] --> chk["Check frontend"] --> dep2{"DEPLOY_FRONTEND_FROM_ACTIONS?"}
  dep2 -- true --> vercel["vercel pull · build · deploy --prod"]
  dep2 -- otherwise --> skip["skipped<br/>(Vercel Git integration deploys)"]
```

**Decisions**

- The backend job gets its own Postgres service container and applies the
  migrations with Flyway before `npm run check`, so the schema tests run in
  CI on every push, not only on a developer's machine.
- The deploy job is gated on a repository **variable**, not on the presence
  of secrets (which a job-level `if` cannot see), so the workflow never
  fails for want of setup and the switch needs no YAML edit.
- Semgrep rather than CodeQL: the repo is private.
- `npm audit` at high severity across all three folders. The first run
  found one: `sharp` 0.34.5 carried four libvips CVEs. Upgraded to 0.35.5
  and the twelve photos were regenerated (sizes changed a little; the
  frontend's image tests re-pinned them).

**Verified locally before the push**

- `npm audit --audit-level=high`: 0 vulnerabilities in frontend, backend
  and root after the `sharp` upgrade.
- gitleaks over all seven commits (Docker, `zricethezav/gitleaks`): no
  leaks found.
- Semgrep with the four rule packs (Docker, `semgrep/semgrep`): 111 rules
  over 120 files, 0 findings.
- `prettier --check .` passes with the new YAML and Markdown; the frontend
  check passes with the regenerated photos (83 tests).

**Verified on GitHub:** run #1 for commit `7762562` on `dev` (Rick's
screenshot, 2026-10-03): all six jobs green on the first try, 1 m 22 s in
all. Format 15 s, Frontend 49 s, Backend 1 m 17 s (the Postgres service,
Flyway and the schema tests included), Database migrations 29 s,
Dependency audit 8 s, Secrets and code scanning 27 s. Run #2 on `main`
after the phase 1 merge: green, 1 m 14 s. The Deploy frontend workflow ran
its check and skipped its deploy, as designed.

**Dependabot's first three PRs went red, and taught two things.**

1. Its grouped npm PRs bundled every major at once (TypeScript 7, ESLint
   10, Vite 8, react-router 8, …) and could not even `npm ci`: reproduced
   in throwaway checkouts, `eslint-plugin-jsx-a11y` does not yet accept
   ESLint 10 and `typescript-eslint` does not yet accept TypeScript 7.
   `dependabot.yml` now groups minor and patch updates only and ignores
   majors; majors are done by hand, one at a time, when their ecosystem has
   caught up.
2. Its `gitleaks-action` 2 → 3 PR changed nothing else, so the failure was
   the job itself on a pull request: gitleaks lists a PR's commits through
   the API, and the workflow's token had `contents: read` only. Every PR
   run of that job would have failed. `permissions` now adds
   `pull-requests: read`. (v3 itself has no breaking changes: it moves the
   action to Node 24, which GitHub requires from September 2026.)

---

## Step 9 · Browser journeys with Playwright

**Created**

| Path | What |
| --- | --- |
| `frontend/playwright.config.ts` | two projects, **phone** (Pixel 7) and **desktop** (Chrome, 1360 × 800), against the production build served by `vite preview` on 4174; traces and screenshots kept on failure |
| `frontend/e2e/helpers.ts` | `watch()` records every request and console error; `expectClean()` asserts nothing left the origin and nothing errored; the forest-photo and no-horizontal-scroll checks |
| `frontend/e2e/journeys.spec.ts` | home (headline, six cards, the right photo for the screen, no sideways scroll); card → tool page → back link; About through the header on desktop and the menu sheet on a phone; the desktop Workshop drop-down; the sheet closing on Escape and on a tap outside; a deep link surviving a refresh; the not-found page never echoing a hostile address; three blue butterflies in view with wing beats out of step; everything still under `prefers-reduced-motion` |
| `frontend/e2e/a11y.spec.ts` | axe-core (WCAG 2.1 A and AA) on five page types, both sizes, **colour contrast included** now that there is a layout engine |
| `frontend/tsconfig.e2e.json` | the journeys typecheck in `tsc -b` with Node and DOM types |
| `frontend/package.json` | `npm run e2e` (build, then Playwright) and `e2e:ui` |
| `.github/workflows/ci.yml` | a seventh job, **Browser journeys**: installs Chromium, builds, runs the suite, keeps the Playwright report for seven days when something fails |

**What it caught on its first run.** Ten axe failures, all colour contrast,
which the jsdom tests could never measure: the dim ink used for the footer
note and the quote attribution (3.6:1 on white), and the honey text on the
"Coming soon" pills (3.1:1). Both tokens were darkened by computing the
WCAG ratio rather than by eye: `--ink-dim` to 4.5:1 on the lightest sky,
`--honey-deep` to 6:1 on its pill.

**Then Rick: "use as much blue as we can for buttons and such but use blue
that passes contrast."** Every accent the reader acts on or reads is now
blue: eyebrows and focus rings in blue-600 (5.5:1 on the lightest sky), the
"Coming soon" chips solid blue-600 with white text (6.2:1), the journey
step icons, the feature bullets, the promise lines and the card hover glow
in blues. The rule, computed for every pair: blue-600 or darker for text on
any sky, white only on blue-600 or darker, blue-500 and lighter for
decoration only. Honey, petal and lavender now live only in the butterflies,
the lights and the logo's body.

**Decisions**

- The journeys run against the **production build**, not the dev server,
  so what is tested is what Vercel serves.
- They are a separate `npm run e2e`, not part of `npm run check`: they need
  a browser installed and take a minute, and the check stays fast enough to
  run before every commit. CI runs both.
- Device-specific journeys skip themselves on the other project rather than
  branching inside, so the report says plainly which ran where.

**Verified**

- Locally: 26 passed, 2 skipped by design (the drop-down on phone, the
  sheet on desktop), 22 s after the build; typecheck, lint and format clean
  with the new files; the frontend unit check unchanged at 83 tests.

- On GitHub: run #8 for `cde8fda` on `dev` (Rick's screenshot, 2026-10-03),
  triggered by hand: all seven jobs green, 1 m 26 s in all; Browser
  journeys 1 m 21 s with Chromium installed fresh on the runner.

**Not verified:** the two Dependabot fixes, which show on Dependabot's next
PRs.

---

## Step 10 · The website goes live on Vercel

**Done by Rick** (2026-10-03): signed in to Vercel with GitHub, imported
`traveller66/booklife-webapp` with **Root Directory `frontend`**, kept the
detected Vite settings (build `npm run build`, output `dist`), no
environment variables, Deploy. First deploy of `main` went straight up.
Production address: **https://booklife-webapp.vercel.app**. Branch
addresses (`…-git-main-….vercel.app`) sit behind Vercel's own sign-in by
default, which is why they answer 302 to curl; the production address is
public.

**Changed in the repo**

| Path | What |
| --- | --- |
| `frontend/playwright.config.ts` | `E2E_BASE_URL=<address>` points the journeys at a live site and starts no server, so what is deployed can be checked with the same 28 tests |
| README, `brain/docs/vercel-hosting.md`, `brain/docs/end-to-end-process.md` | say the site is live, how, and what branch addresses do |

```mermaid
flowchart LR
  dev["push to dev"] --> ci["CI (7 jobs)"]
  ci -- green --> merge["merge dev → main"]
  merge --> vercel["Vercel Git integration<br/>builds frontend/ · deploys"]
  vercel --> prod["booklife-webapp.vercel.app<br/>production, public"]
  dev -. "also" .-> preview["branch address<br/>behind Vercel sign-in"]
  prod --> checks["checked from outside:<br/>curl headers · routes · assets<br/>Playwright journeys, phone + desktop"]
```

**Verified from outside, with curl**

- `GET /` → 200 `text/html` with every header `vercel.json` promises:
  the strict Content-Security-Policy, HSTS, nosniff, DENY framing,
  the referrer policy, the permissions policy, same-origin opener policy.
- `/about`, `/rhymes` and `/no-such-page` all → 200 `index.html` (the SPA
  rewrite), so deep links survive a refresh and the app shows the right
  page or Not Found.
- `/forest/phone-720.avif` → 200 `image/avif`, 62 kB; `/favicon.svg` → 200.
- The page references no other origin at all.

**Verified with the Playwright journeys against the live address:**
`E2E_BASE_URL=https://booklife-webapp.vercel.app npx playwright test` →
26 passed, 2 skipped by design, 33 s: every journey, no request off the
origin, no console errors, axe clean with colour contrast, on a phone and a
desktop, against what Vercel actually serves.

**Not verified:** a real phone on a real network; Vercel's preview
addresses for `dev` pushes (behind its sign-in); what happens on the first
push to `main` that only changes `brain/` (a harmless rebuild, expected).

---

## Step 11 · Tuning the forest with Rick and his wife

An evening of live tuning on the dev server (http://localhost:5174), one
change at a time, each one looked at before the next. Everything here is in
one commit because none of it was worth shipping half-way.

**What Rick and his wife asked for, in order**

1. "Background image is a little too washed and bright" → the blue wash
   thinned by three notches ("a little thinner", "a little less haze", "one
   notch lower"), to alphas 0.3/0.16/0.2/0.44 top to bottom on desktop.
2. "Make the mist less defined, just thinner; looks weird when you box it
   into shapes" → the `.mist` pocket behind text became a shapeless haze
   (a radial gradient blurred 34 px, long fade, low peak) and the words got
   a halo in `text-shadow` instead of a box.
3. "She wants to know if we can make the person in the image a girl" →
   five candidate photos were tried (originals kept, not shipped), then "a
   beautiful and mysterious mossy forest glen" → Griffin Quinn's Hoh
   rainforest glade (Unsplash `E8euERG09gM`) is the new wide photo, no
   person in it; the phone photo is unchanged. "Too bright" →
   `filter: saturate(1.15) contrast(1.08) brightness(0.84)` on the photo
   and a sunrise grade (a warm radial glow top-right over a gold → peach →
   lavender gradient, `mix-blend-mode: overlay` at 0.7) for colour.
4. "Words are hard to read" on the new photo → the halo and haze above,
   heavier; then "the mist could work thicker on this pic" → a central fog
   bank (a blurred radial ellipse) with the two mist bands thinned again
   ("the bands still thinner").
5. "She doesn't like the butterflies as they are, can we do something
   different" → pixies made of light (decision log). Then "bolder", "only a
   few, bolder, a few less light orbs" → three pixies, 17 orbs; then "liked
   the pixies smaller and give them more of a random drift pattern", "a
   little smaller", "slower", "more spread out and random in their paths"
   → scales 1.1 / 0.9 / 0.8, one pixie at each side and the blue one in
   the middle, three wander paths of 10 to 12 waypoints with uneven timing
   and easing over 64 / 77 / 89 s, plus a jitter and a breathe on top.
6. "If they enter, have the mist where they are disappear" → the mist is
   masked and each pixie clears a soft pocket in it as it passes (decision
   log: the mask, `data-sync`, shared start times).
7. "More of the light orbs spread across the screen, of slightly different
   sizes" → 26 orbs from one edge to the other, radii 2.2 to 5.2.
8. "Perfect."

**Changed**

| Path | What |
| --- | --- |
| `frontend/src/components/ForestBackdrop.tsx` | Sunrise grade layer; fog bank; the mist layers under `mask="url(#bl-clearing)"`; `PIXIES` data drives both the `<Pixie>` lights and their `<Clearing>` discs in the mask; 26 orbs; `data-sync` on the animated groups; butterfly drawing and wing gradients removed |
| `frontend/src/components/ForestBackdrop.module.css` | Photo grade; `.sunrise`; thinner `.wash`; pixie breathe + jitter; three `wander*` keyframe paths; slower twirls; butterfly rules removed |
| `frontend/src/styles/global.css` | `.mist` text halo and shapeless haze; `.pill--blue` |
| `frontend/src/lib/animation.ts` | Scatter keeps `data-sync` groups in step; applies offsets as start times |
| `frontend/src/content/forest-images.ts`, `public/forest/desktop-*`, `tools/images/optimise.mjs` | The Hoh glade as the wide photo (its originals and the other candidates stay out of git) |
| Tests | `ForestBackdrop.test.tsx` (26 orbs, three pixies spread with blue in the phone band, the mask and its clearings mirror the pixies, every `mask`/`fill`/`filter` reference declared), `animation.test.ts` (sync groups, start-time path, id fallback), `forest-images.test.ts` (budget 520 kB with the reason), `e2e/journeys.spec.ts` (pixies and lights out of step; each pixie and its clearing at the same millisecond) |
| `brain/references/images.md` | The new photo, the candidates, the new size budget |

```mermaid
flowchart TB
  subgraph svg["ForestBackdrop SVG (viewBox 1440×900)"]
    direction TB
    defs["defs: glow filters · mist gradients · bl-clear gradient<br/>mask#bl-clearing = white rect + one Clearing per pixie"]
    mist["g mask=url(#bl-clearing)<br/>fog bank ellipse · drifting band · floor band"]
    orbs["26 Orbs (floatA/B/C, random phase)"]
    pixies["3 Pixies: g.wanderX[data-sync=hue] › g.pixie[data-sync=hue] › glow · core · sparkles(twirl)"]
  end
  PIXIES["PIXIES[] (x, y, scale, hue, flight, twirl)"] --> pixies
  PIXIES --> defs
  scatter["scatterAnimationPhases()<br/>same data-sync + same animation name → same startTime"] --> pixies
  scatter --> defs
  defs -. "mask follows the pixie exactly" .-> mist
```

**Verified**

- In headless Chromium against the dev server: screenshots at 1360 × 800
  after each change (the ones Rick was looking at on his screen); the
  animation list read through the Web Animations API, which is how two
  bugs were found and fixed before the commit: a patch had cut the
  `pixieBreathe`, `.sparkle` and twirl rules (the sparkles went black, the
  breathe never ran) and, with those restored, each pixie's wander ran
  ~280 ms behind its clearing's (the seek-versus-start-time story in the
  decision log). After the fix every pixie and its clearing report the
  same `startTime` and `currentTime` to the millisecond.
- `npm run check` at the root: green, both apps (frontend 85 unit tests,
  statements 99 %, branches 92.6 %, functions and lines 100 %; backend
  unchanged). `npx prettier --check .` clean.
- `npm run e2e`: 28 passed, 2 skipped by design, 42 s, phone and desktop,
  including the two new forest journeys and axe with colour contrast.

**Not verified**

- Firefox and Safari: the mask's content is animated by CSS, which
  Chromium handles; the other engines were not opened. If a hole ever sits
  still while its pixie moves, that is where to look.
- A real phone: the pixies' spread was judged on desktop; on a phone only
  the blue one starts in view and the others wander in and out.
- The live site: not yet deployed when this was written (the merge to
  `main` follows this commit).

---

## Step 12 · My Stories: the first tool

Phase 2 begins. The plan was agreed in six sub-steps (12a–12f) and run in
that order, each verified before the next; the whole step lands in one
commit on `dev`. `main` stays at the phase 1 release until the backend is
hosted (decision log).

**Created and changed**

| Path | What |
| --- | --- |
| `backend/db/migration/V2__stories_archived_at.sql` | `stories.archived_at TIMESTAMPTZ` and `stories_shelf_idx` (account, updated_at DESC, where not archived) |
| `backend/src/server/db/schema.integration.test.ts` | version 2 expected; a test for the new column and index |
| `backend/src/server/auth/current-account.ts` | `currentAccountId()`: the seeded local writer, the one seam sign-in replaces |
| `backend/src/server/features/stories/stories.schemas.ts` | zod: `CreateStorySchema`, `UpdateStorySchema` (at least one field), `ListStoriesQuerySchema`, `StoryIdSchema`; strict objects, limits equal to V1's CHECKs |
| `…/stories.errors.ts` | `StoryError` with `invalid`, `not_found`, `world_not_found` and a list of issues |
| `…/stories.repository.ts` | five static parameterised queries; COALESCE/CASE partial update; rows mapped to `Story` (camelCase, ISO dates, no account id); a foreign-key refusal becomes `world_not_found`; the pool is looked up at the first query, not at construction |
| `…/stories.service.ts` | validates, calls the repository, throws typed errors; all methods async; `storiesService()` built once, lazily |
| `…/README.md` | what the folder is and its status |
| `backend/src/server/http/write-guards.ts` | `guardWrite()`: own site (403) → JSON declared (415) → body parses within 256 kB (400); `refuseStranger()` for DELETE |
| `backend/src/server/http/feature-errors.ts` | `respondToError()`: typed error → 404 or 400 with issues; anything else → logged, 500 with nothing from inside |
| `backend/src/server/http/responses.ts` | `noContent()` (204 with the security headers) |
| `backend/src/app/api/stories/route.ts`, `…/[id]/route.ts` | `GET/POST /api/stories`, `GET/PATCH/DELETE /api/stories/:id`; `force-dynamic`, Node runtime |
| `frontend/src/lib/api.ts` | the one door to the network: relative `/api/…` only, same-origin credentials, non-JSON answer = unreachable, `ApiError` with a kind, message, issues and status |
| `frontend/src/lib/stories.ts` | `listStories`, `getStory`, `createStory`, `updateStory`, `deleteStory`; `draftOf()` and `diffStory()` (send only what changed) |
| `frontend/src/lib/time.ts` | `timeAgo()`: "just now", "3 hours ago", "yesterday", then a date |
| `frontend/src/lib/describe-error.ts` | the words for a failed request: the server's issues, then its message, then a plain fallback |
| `frontend/src/pages/StoriesPage.tsx` | the shelf at `/stories`: new-story form, cards newest edit first, "On the shelf" / "Put away" views, empty states, the out-of-reach notice |
| `frontend/src/pages/StoryPage.tsx` | one story at `/stories/:id`: title, kind, status, synopsis; save (only the diff), put away / bring back, delete behind a native `<dialog>` confirmation; not-found and out-of-reach states |
| `frontend/src/components/StoryCard.tsx`, `BackendNotice.tsx` | a story on the shelf; the "The workshop is out of reach" notice with Try again |
| `frontend/src/content/site.ts` | the stories tool is `live`; `storyKinds`, `storyStatuses`, and every word on the two pages in `stories` |
| `frontend/src/content/icons.ts` | `plus`, `check`, `archive`, `trash` |
| `frontend/src/styles/global.css` | `.field`, `.input`, `.hint`, `.alert`, `.btn-danger`, `.btn:disabled` |
| `frontend/src/router.tsx` | `stories` and `stories/:id` ahead of the `:slug` placeholder |
| `frontend/src/test/security.test.ts` | the phase 1 "no network calls" test retired; two tests replace it (fetch in `lib/api.ts` only; every address `/api/…`) |
| `frontend/src/test/fake-api.ts` | an in-memory stand-in for the routes, for the page tests |
| `frontend/e2e/stories.spec.ts` | four browser journeys (see Verified) |

### What happens when a story is saved

```mermaid
sequenceDiagram
  participant R as Reader
  participant P as StoryPage (browser)
  participant A as lib/api.ts
  participant V as Vite dev server :5174
  participant X as proxy.ts
  participant H as api/stories/[id]/route.ts
  participant S as stories.service
  participant Q as stories.repository
  participant D as Postgres
  R->>P: edits the title, clicks Save
  P->>P: diffStory(story, draft) → { title }  (nothing else is sent)
  P->>A: PATCH /api/stories/:id  { title }
  A->>V: fetch, same-origin, JSON
  V->>X: /api/* forwarded to :8457
  X->>X: rate limit · CORS · security headers
  X->>H: PATCH
  H->>H: guardWrite: own site? JSON? parses?  (403 / 415 / 400)
  H->>S: update(currentAccountId(), id, body)
  S->>S: UpdateStorySchema.parse  (→ StoryError 'invalid')
  S->>Q: update(accountId, id, patch)
  Q->>D: UPDATE … SET title = COALESCE($3, title) … WHERE id = $1 AND account_id = $2 RETURNING …
  D-->>Q: row (updated_at stamped by the trigger)
  Q-->>S: Story
  S-->>H: Story  (or 'not_found' → 404)
  H-->>A: 200 { story } + the nine security headers
  A-->>P: story
  P-->>R: heading renamed, "Saved."
  Note over A: no JSON back (a static host served index.html) → "The workshop is out of reach"
```

**Security built in with the feature**

| Threat | Defence | Tested in |
| --- | --- | --- |
| Another account's story read, changed or deleted | every query has `AND account_id = $n`; the FK on `world_id` carries `account_id` | `stories.repository.integration.test.ts` |
| SQL injection through a title, synopsis or id | parameter binding only; ids must be UUIDs before any query | repository (injection strings stored and read back verbatim), schemas, service |
| Unknown or wrong-typed fields, oversized text | strict zod objects with V1's limits; unknown keys refused | `stories.schemas.test.ts` (hostile strings, `__proto__`, wrong types) |
| Cross-site writes | `guardWrite()` before any body is read | `write-guards.test.ts`, both route tests |
| Internals in error messages | `respondToError()` logs the real error, answers the fallback in production | `feature-errors.test.ts`, route tests |
| The website calling anything but its own API | `lib/api.ts` is the only `fetch`, and only `/api/…` | `security.test.ts`, `api.test.ts` |
| A story title rendered as markup | React text nodes only; no `dangerouslySetInnerHTML` (phase 1 test) | `StoryCard.test.tsx`, `StoriesPage.test.tsx`, journey |

**Verified**

- Backend `npm run check`: typecheck, lint with zero warnings, 178 tests
  (23 files), lines 99 %, branches 97 %, functions 99 %, statements 99 %.
  With `TEST_DATABASE_URL` set, the 26 integration tests ran against the
  Docker Postgres 17 (schema at version 2; the repository with seven
  injection strings; another account's rows invisible; the world FK
  refused across accounts).
- The API live, with curl against `next dev` on 8457: list; create → 201
  with `Location`; empty title + bad kind + unknown key → 400 with three
  named issues; a foreign origin → 403; `text/plain` → 415; an injection
  string stored as plain text; rename and status; archive → `archivedAt`
  set, shelf 1 / archive 1; `?archived=maybe` → 400; `{}` patch → 400
  "Nothing to change."; a malformed and an unknown id → 404; delete → 204,
  again → 404; a stranger's delete → 403.
- Frontend `npm run check`: 130 tests (22 files), statements 99 %,
  branches 92.5 %, functions 98 %, lines 98 %; axe on both new pages in
  their out-of-reach state.
- In Claude's browser pane against the two dev servers (Vite proxying to
  the backend, the real Postgres behind it): the shelf loads (`GET
  /api/stories` 200); "The Mossy Glade" created (201) and shown with
  "Edited just now"; opened; renamed and set to drafting (PATCH 200); put
  away (PATCH 200, the pill and note appear, the button flips); deleted
  through the dialog (DELETE 204) and back on the empty shelf; no console
  errors; at 375 px wide, zero horizontal overflow.
- `npm run e2e`: 36 passed, 2 skipped by design, 37 s, phone and desktop,
  including the four new journeys in `e2e/stories.spec.ts` (the
  out-of-reach notice with no backend; the whole create → open → rename →
  put away → bring back → delete flow against an in-browser fake of the
  API; a refusal shown in the server's words and a hostile title kept as
  text; axe with real colour contrast on the loaded shelf and story page).
  Two things the run taught: `vite preview` inherits `server.proxy`, so
  with the backend left running the "no backend" journey quietly reached
  it; `preview.proxy` is now empty, so the preview is a static host like
  Vercel. And Chromium logs that host's 404 for `/api/stories` as a console
  error, which the journey now allows by name (and only that).

**Not verified**

- Firefox and Safari (the native `<dialog>` and `:has()` are fine in
  current versions, but were not opened).
- The live site after a merge: by decision there is none until go-live.
- ~~`next build` with the new routes.~~ CI run #16 for `5ba7c1e`: all seven
  jobs green in 3 m 1 s, the backend job (which runs `next build`) in
  1 m 14 s and the browser journeys in 2 m 57 s.

## Step 13a · Characters: the profiles

The first nested feature. The shape was agreed on 2026-10-04 (decision log:
profiles first, the relationship map second); the plan for 13a was presented
in four sub-steps (backend, frontend, verification, notes) and Rick said
"go". No migration: the `characters` table from V1 already holds a name, a
role (protagonist, antagonist, supporting, minor), traits, backstory, arc
and notes, with a composite foreign key to its story. One commit on `dev`;
`main` still waits for the hosted backend.

**Created and changed**

| Path | What |
| --- | --- |
| `backend/src/server/features/feature-error.ts` | `FeatureError<Code>`: the base every feature's error extends (code, message, issues). `StoryError` now extends it; `respondToError()` handles the base, so a new feature needs no change in the HTTP layer |
| `backend/src/server/features/characters/characters.schemas.ts` | zod: `CreateCharacterSchema` (name required, role defaults to supporting), `UpdateCharacterSchema` (at least one field), `CharacterIdSchema`; strict objects, limits equal to V1's CHECKs (120 / 5 000 / 50 000 / 20 000 / 50 000) |
| `…/characters.errors.ts` | `CharacterError` with `invalid` and `not_found` only; a story that is not this account's is simply not found |
| `…/characters.repository.ts` | six static parameterised queries: list a story's cast by name, `storyExists`, get, create, COALESCE update, delete; a foreign-key refusal on create becomes "No such story." |
| `…/characters.service.ts` | validates, calls the repository, throws typed errors; an empty cast asks `storyExists` afterwards so an unknown story is a 404 and an empty story is `[]` |
| `…/README.md` | what the folder is and its status |
| `backend/src/app/api/stories/[id]/characters/route.ts` | `GET` the cast, `POST` a character (201, `Location: /api/characters/:id`) |
| `backend/src/app/api/characters/[id]/route.ts` | `GET/PATCH/DELETE /api/characters/:id` |
| `backend/src/server/http/feature-errors.ts` | maps `FeatureError` instead of `StoryError` |
| `frontend/src/lib/characters.ts` | `listCharacters`, `getCharacter`, `createCharacter`, `updateCharacter`, `deleteCharacter`; `draftOf()` and `diffCharacter()` (send only what changed) |
| `frontend/src/components/CastSection.tsx` | on the story page: the cast by name with a role pill, each a link to the profile; an add form (name, role); loading, empty, failed (with Try again only when the backend was out of reach) |
| `frontend/src/pages/CharacterPage.tsx` | `/stories/:id/characters/:characterId`: name, role, traits, backstory, arc, notes; save the diff; delete behind a `<dialog>`; a character reached under the wrong story is "not there" |
| `frontend/src/pages/CharactersPage.tsx` | `/characters` from the Workshop menu: the way in. Lists the shelf, each story a door to its cast; points to the shelf when it is empty |
| `frontend/src/pages/StoryPage.tsx` | renders `CastSection` under the story once it has loaded |
| `frontend/src/content/site.ts` | the characters tool is `live`; `characterRoles`; every word on the three surfaces in `characters` |
| `frontend/src/router.tsx` | `stories/:id/characters/:characterId` and `characters` ahead of the `:slug` placeholder |
| `frontend/src/test/fake-api.ts` | answers the two characters routes too; `makeCharacter()` |
| `frontend/e2e/characters.spec.ts` | three browser journeys (see Verified); `stories.spec.ts` answers the cast request; `journeys.spec.ts` expects the live Characters heading |
| `.claude/launch.json` | a `backend` entry, so the preview tools can start the API as well as the website |

### Where a character lives

```mermaid
flowchart LR
  subgraph Website
    W["/characters · Whose story?"] -->|a story| S["/stories/:id · story + CastSection"]
    S -->|a name| C["/stories/:id/characters/:characterId · CharacterPage"]
  end
  subgraph API
    S -->|GET, POST| L["/api/stories/:id/characters"]
    C -->|GET, PATCH, DELETE| O["/api/characters/:id"]
    L --> SVC[characters.service]
    O --> SVC
    SVC --> REPO[characters.repository]
  end
  subgraph Postgres
    REPO --> T[(characters)]
    T -. "FK (story_id, account_id)" .-> ST[(stories)]
  end
```

Three things the picture settles for every nested feature after this one:

1. **The database checks the parent.** `POST /api/stories/:id/characters`
   runs one `INSERT`; if the story is not this account's, Postgres refuses the
   composite foreign key and the repository turns code `23503` into
   `CharacterError('not_found', 'No such story.')`. No "does the story
   exist?" query before every write, and no way to attach a character to a
   stranger's story whatever the service does.
2. **An empty list is not a missing parent.** `GET` the cast of an unknown
   story must be a 404, but the cast query returns `[]` for both cases. The
   service asks `storyExists` only when the cast came back empty: one query
   on the common path, two on the rare one.
3. **The address carries the parent.** A profile lives at
   `/stories/:id/characters/:characterId`; the page compares the character's
   `storyId` with the URL and treats a mismatch as not found, so a mistyped
   or hand-made link never shows one story's character under another.

**Security built in with the feature**

| Threat | Defence | Tested in |
| --- | --- | --- |
| A character added to, read from, or deleted in another account's story | every query has `AND account_id = $n`; the FK on `(story_id, account_id)` refuses the cross-account insert | `characters.repository.integration.test.ts` (a stranger's story and character) |
| SQL injection through a name, a text field or an id | parameter binding only; ids must be UUIDs before any query | repository (seven injection strings stored and read back verbatim), schemas, service |
| Unknown or wrong-typed fields, oversized text, prototype keys | strict zod objects with V1's limits | `characters.schemas.test.ts` |
| Cross-site writes | `guardWrite()` / `refuseStranger()` before any body is read | both route tests |
| Internals in error messages | `respondToError()` logs the real error, answers the fallback | route tests, `feature-errors.test.ts` |
| A name rendered as markup | React text nodes only | `CastSection.test.tsx`, journey |
| The website calling anything but its own API | `lib/characters.ts` goes through `lib/api.ts`; the address test in `security.test.ts` still holds | `security.test.ts`, `characters.test.ts` |

**Verified**

- Backend `npm run check`: typecheck, lint with zero warnings, 251 tests
  (30 files), statements 100 %, branches 98.6 %, functions 100 %, lines
  100 %. With `TEST_DATABASE_URL` set, the 11 new integration tests ran
  against the Docker Postgres 17 (seven injection strings; another
  account's story refused on create; another account's character invisible
  to get, list, update and delete; the cast gone with its story).
- The API live, with curl against the running `next dev` on 8457: empty cast
  → 200 `[]`; unknown and malformed story → 404; create → 201 with
  `Location`, the name trimmed; empty name + bad role + unknown key → 400
  with three named issues; a foreign origin → 403; `text/plain` → 415;
  create under an unknown story → 404; an injection string stored as plain
  text; the cast listed by name; patch traits and arc → 200 with the rest
  untouched; `{}` → 400 "Nothing to change."; bad role → 400; malformed and
  unknown id → 404; a stranger's delete → 403; delete → 204, again → 404;
  deleting the story → its cast answers 404; the security headers on a 404.
- Frontend `npm run check`: 166 tests (26 files), statements 97.9 %,
  branches 91.4 %, functions 98.8 %, lines 99.5 %; axe on the cast section,
  the profile and the way-in page with data loaded, and on the two new
  routes in their out-of-reach state. Root `npm run check` and
  `prettier --check .` green.
- In Claude's browser pane against the two dev servers and the real
  Postgres: `/characters` with the empty shelf; a story created; its cast
  section loads (`GET …/characters` 200) and says "No one yet"; "  Wren  "
  added as protagonist (201, trimmed, the pill shown); the profile opened
  (200); traits and arc typed and saved (PATCH 200, "Saved."); a fresh load
  shows them kept; the delete dialog cancelled, then confirmed (DELETE 204),
  back on the story with an empty cast; `/characters` lists the story as a
  door; no console errors anywhere; at 375 px wide, zero horizontal
  overflow on the profile, the story page and the way-in page. The test
  story was deleted afterwards (204), so the shelf is as it was.
- `npm run e2e`: 42 passed, 2 skipped by design, 49 s. The three new
  journeys in `e2e/characters.spec.ts` (the way in → the cast → add → open →
  edit → delete, with the dialog cancelled first; a refusal in the API's
  words and a hostile name kept as text; axe with real colour contrast on
  the way-in page, a story with its cast, and a profile) passed on phone and
  desktop. Two older journeys needed a line each: the stories flow now
  answers the cast request (the story page asks for it), and the Workshop
  drop-down journey expects "Whose story?" because Characters is live.

**Not verified**

- Firefox and Safari.
- ~~`next build` with the new routes.~~ CI run #17 for `2aa4097`: all seven
  jobs green in 3 m 24 s, the backend job (which runs `next build`) in
  1 m 22 s and the browser journeys in 3 m 20 s.
- The live site: unchanged on purpose (`main` is still phase 1).

## Step 13b · The relationship map

The second half of Characters, and the first many-to-many table. The plan
(migration, backend, frontend, verification, notes) was presented after 13a
was green on GitHub and Rick said "go". One commit on `dev`; `main` still
waits for the hosted backend.

**Created and changed**

| Path | What |
| --- | --- |
| `backend/db/migration/V3__character_relationships.sql` | the table: one row per pair in canonical order (`CHECK (character_a < character_b)`, which also forbids a self-relation), `UNIQUE (character_a, character_b)`, a kind from a checked list of nine, a note up to 5 000 characters; both characters referenced together with `story_id` and `account_id`; a new unique key on `characters (id, story_id, account_id)` for those references to point at; indexes on the story, both characters and the account; the `updated_at` trigger |
| `backend/src/server/db/schema.integration.test.ts` | version 3, eight tables; a V3 block proving the canonical order, the one-row-per-pair key, the kind list, the note limit, the defaults, same story and account, and the cascades from a character and a story |
| `backend/src/server/features/relationships/relationships.schemas.ts` | zod: `CreateRelationshipSchema` (two characters in any order, kind defaults to other, note defaults to empty, a self-pair refused), `UpdateRelationshipSchema` (kind and note only; the pair never changes), `RelationshipIdSchema` |
| `…/relationships.errors.ts` | `RelationshipError` with `invalid`, `not_found`, `character_not_found`, `already_linked` |
| `…/relationships.repository.ts` | six static parameterised queries, every read joined to both characters' names; Postgres's refusals translated by constraint: the unique key → "Those two are already linked.", a character key → "Both characters must be in this story." naming the side, the story key → 404 |
| `…/relationships.service.ts` | validates, sorts the pair into canonical order, calls the repository; an empty list asks `storyExists` afterwards |
| `…/README.md` | what the folder is and its status |
| `backend/src/app/api/stories/[id]/relationships/route.ts` | `GET` a story's ties, `POST` one (201, `Location: /api/relationships/:id`) |
| `backend/src/app/api/relationships/[id]/route.ts` | `GET/PATCH/DELETE /api/relationships/:id` |
| `frontend/src/lib/relationships.ts` | the API functions; `involves()`, `otherSide()`, `tiesOf()` read a canonical row from one character's side |
| `frontend/src/lib/relationship-map.ts` | `layoutMap()`: the cast round a circle (first at the top, clockwise), a line per tie with the kind at the midpoint; pure, no React or SVG |
| `frontend/src/components/RelationshipMap.tsx` | the map on the story page: plain SVG, `aria-hidden`, with the same ties listed in words under it, each name a link to the profile; "a map needs two characters" and "no ties yet" states |
| `frontend/src/components/RelationshipsSection.tsx` | the ties on a profile: each with its kind and note editable in place (Save enabled only when something changed) and a Remove button; an add form offering only cast members not yet tied; "tied to everyone already" when none are left |
| `frontend/src/components/CastSection.tsx`, `pages/CharacterPage.tsx` | render the map under the cast, and the ties under the profile |
| `frontend/src/content/site.ts` | `relationshipKinds`; every word in `relationships` |
| `frontend/src/test/fake-api.ts` | answers the two relationships routes with the same refusals as the server; `makeRelationship()` |
| `frontend/e2e/relationships.spec.ts` | two browser journeys (see Verified); `stories.spec.ts` and `characters.spec.ts` answer the ties request |

### The row, and who holds its rules

```mermaid
erDiagram
  stories ||--o{ characters : "story_id, account_id"
  stories ||--o{ character_relationships : "story_id, account_id"
  characters ||--o{ character_relationships : "character_a, story_id, account_id"
  characters ||--o{ character_relationships : "character_b, story_id, account_id"
  character_relationships {
    uuid id PK
    uuid account_id FK
    uuid story_id FK
    uuid character_a FK "character_a < character_b"
    uuid character_b FK "UNIQUE with character_a"
    text kind "family | friend | ally | rival | enemy | lover | mentor | colleague | other"
    text note "<= 5000"
  }
```

The code's share is small on purpose. The **service** sorts the two ids so
the writer can send the pair either way round. The **repository** turns the
constraint Postgres names in its refusal into the feature's own words. The
**pages** read one canonical row from either side with `otherSide()`. The
rules themselves (one row per pair, no self-relation, same story and
account) are the table's, so nothing in TypeScript can forget them: the
schema test proves each one against Postgres, and the repository's
integration test proves the translation.

**Security built in with the feature**

| Threat | Defence | Tested in |
| --- | --- | --- |
| A tie made across accounts or across stories | both character columns reference `characters (id, story_id, account_id)`; every query has `AND account_id = $n` | `schema.integration.test.ts`, `relationships.repository.integration.test.ts` |
| SQL injection through a note or an id | parameter binding only; ids must be UUIDs before any query; no template fragments in SQL text (the hygiene test refused the first draft's shared `SELECT` constant, so the text is written out in each query) | repository (six injection strings), schemas, service, `sql-hygiene.test.ts` |
| Changing the pair through a patch | `UpdateRelationshipSchema` is strict with kind and note only | `relationships.schemas.test.ts`, live curl |
| Cross-site writes | `guardWrite()` / `refuseStranger()` | both route tests |
| A name or note rendered as markup, in the drawing or the list | React text nodes only, SVG `<text>` included | `RelationshipMap.test.tsx` |
| The website calling anything but its own API | `lib/relationships.ts` goes through `lib/api.ts` | `security.test.ts`, `relationships.test.ts` |

**Verified**

- Backend `npm run check`: typecheck, lint with zero warnings, 316 tests
  (36 files), statements 100 %, branches 98.9 %, functions 100 %, lines
  100 %. With `TEST_DATABASE_URL` set: the schema test at version 3 with the
  V3 block (18 tests), and the 11 new repository integration tests
  (injection strings; the same pair twice, either way round; a character
  from another story, another account, or nowhere, naming the side; a
  stranger's row invisible; the tie gone with a character).
- V3 applied to the Docker database with `npm run db:migrate`
  (`flyway info`: 1, 2, 3 all Success).
- The API live, with curl against the running `next dev` on 8457: empty list
  → 200 `[]`; unknown and malformed story → 404; create → 201 with
  `Location`, the pair returned in canonical order with both names; the same
  pair reversed → 400 "Those two are already linked."; a self-pair → 400
  naming `characterB`; a character from another story → 400 "Both characters
  must be in this story."; bad kind + unknown key → 400 with two issues; a
  foreign origin → 403; `text/plain` → 415; an injection string in the note
  stored as text; the list ordered by the first name; patch kind → 200 with
  the note kept; `{}` → 400; patching the pair → 400 "Unrecognized key";
  unknown and malformed id → 404; a stranger's delete → 403; delete → 204,
  again → 404; deleting a character → its ties gone.
- Frontend `npm run check`: 194 tests (30 files), statements 97.8 %,
  branches 89.9 %, functions 98.7 %, lines 99.3 %; the layout proven in
  Node (even spacing, labels outside the circle on the node's side, every
  point inside the drawing for 1 to 12 characters, ties to a missing
  character left out); axe on the map and the ties section with data.
- In Claude's browser pane against the two dev servers and the real
  Postgres: a story with Wren and Ash; the map says "No ties yet"; on Wren's
  profile, Ash offered as the only choice, Rival chosen, a note typed, the
  tie added (POST 201), the row shown and "Tied to everyone in the cast
  already."; the story page draws two nodes and one line with "Rival" at
  the midpoint and lists the tie in words; from Ash's side the same tie reads "Tie with
  Wren", its kind changed to Friend and saved (PATCH 200, Save disabled
  again), then removed (DELETE 204) and both the profile and the map say
  "No ties yet"; at 375 px wide, zero horizontal overflow with the map
  drawn. The test story was deleted afterwards, so the shelf is as it was.
- `npm run e2e`: 46 passed, 2 skipped by design, 52 s (phone and desktop),
  including the two new journeys in `e2e/relationships.spec.ts` (a tie made
  from a profile, seen from the other side, its kind changed, drawn on the
  story page as two nodes and a line and listed in words, then removed; axe
  with real colour contrast on a profile with ties and a story page with a
  drawn map). The first run found that a wait for the word "Mentor" matched
  a hidden `<option>`; the journey now waits for the tie row and the drawn
  line instead.

**Not verified**

- Firefox and Safari.
- `next build` with the new routes locally (CI's backend job runs it).
- The live site: unchanged on purpose (`main` is still phase 1).
- How the drawing looks with a large cast (labels will overlap past a dozen
  or so names; the list under it stays readable).

## Step 14 · The book editor

Rick's direction at the start of the session: the My Stories cards should
open the story in an editor that has everything needed to write a book:
the story's information, chapters, pages, scenes, an outline, and a
three-act beat sheet with explanations and examples on hover that helps the
writer see what happens when and whether it is in the right place. The
editor is the main part of the app. The plan (14a the migration and the
API, 14b the editor in the browser, 14c the beat sheet, 14d the notes) was
presented and Rick said "go". Worldbuilding moved to step 15. Three commits
on `dev`, one per part; `main` still waits for the hosted backend.

### 14a · Migration V4 and the manuscript API

**Created and changed**

| Path | What |
| --- | --- |
| `backend/db/migration/V4__manuscript.sql` | `chapters` (story, position, title, summary) and `scenes` (chapter, position, title, summary, goal, location, point-of-view character, tension 1 to 5, `body`, and `word_count` as a generated column: runs of non-whitespace, kept by Postgres); positions unique per parent and `DEFERRABLE INITIALLY DEFERRED`; a scene's chapter and its point-of-view character held to its own story by composite keys (`scenes_chapter_fkey`, `scenes_pov_fkey`); `stories.target_words`; the cascades (a chapter takes its scenes, a story takes both, a character only clears the point of view) |
| `backend/src/server/db/schema.integration.test.ts` | version 4, ten tables; a V4 block (the target's bounds, positions unique per story but renumberable in one statement, the generated count including the "only whitespace" case, every text bound, the keys, the cascades). The deferred keys are checked with `SET CONSTRAINTS … IMMEDIATE`, since a rolled-back test never reaches the commit that would otherwise check them |
| `backend/src/server/features/chapters/*` | schemas (a title may be empty), errors (`invalid`, `not_found`), repository (the manuscript read: two queries and a pure `assembleManuscript()`; create appends after the highest position through an `INSERT … SELECT` from the story row, so no row means no such story; reorder is one statement whose `valid` CTE is true only when the list names every chapter exactly once), service (a reorder that renumbered fewer rows than it named is refused, or 404 when the story is gone), README |
| `backend/src/server/features/scenes/*` | the same shape for scenes: create appends from the chapter row; a patch may carry `chapterId`, which moves the scene to the end of that chapter in the same statement (a `target` CTE, a `LEFT JOIN` so a missing chapter still sets the column and lets the foreign key refuse it); the two keys translated to `chapter_not_found` and `character_not_found` naming the field |
| `backend/src/app/api/stories/[id]/manuscript/route.ts` | `GET` the tree (no prose) |
| `backend/src/app/api/stories/[id]/chapters/route.ts`, `…/chapters/order/route.ts` | `POST` a chapter (201, `Location`); `PUT` the order |
| `backend/src/app/api/chapters/[id]/route.ts`, `…/scenes/route.ts`, `…/scenes/order/route.ts` | one chapter (`GET/PATCH/DELETE`); `POST` a scene; `PUT` the scenes' order |
| `backend/src/app/api/scenes/[id]/route.ts` | one scene, prose included (`GET/PATCH/DELETE`) |
| `backend/src/server/features/stories/*` | `Story` carries `targetWords`, `chapterCount` and `wordCount`; every read counts with two scalar subqueries; `targetWords` in the schemas and the update |

### The rows, and who holds their rules

```mermaid
erDiagram
  stories ||--o{ chapters : "story_id, account_id"
  stories ||--o{ scenes : "story_id, account_id"
  chapters ||--o{ scenes : "chapter_id, story_id, account_id"
  characters |o--o{ scenes : "pov_character_id, story_id, account_id (SET NULL)"
  stories ||--o{ story_beats : "story_id, account_id"
  scenes |o--o{ story_beats : "scene_id, story_id, account_id (SET NULL)"
  chapters {
    uuid id PK
    int position "UNIQUE per story, deferred"
    text title "<= 200, may be empty"
    text summary "<= 5000"
  }
  scenes {
    uuid id PK
    int position "UNIQUE per chapter, deferred"
    text title "<= 200"
    text summary "<= 5000"
    text goal "<= 2000"
    text location "<= 200"
    smallint tension "1..5 or NULL"
    text status "to_do, in_progress, first_draft, revised, done or NULL (V11, step 29a)"
    text body "<= 200000"
    int word_count "GENERATED from body"
  }
  story_beats {
    uuid id PK
    text beat "one of 15 keys, UNIQUE per story"
    text note "<= 5000"
    uuid scene_id FK "nullable"
  }
```

As in 13b, the code's share is small: the services sort and validate, the
repositories translate Postgres's refusals, and the rules (one position per
parent, a scene in its own story, the count true to the prose, one row per
beat) are the tables'.

### 14b · The editor in the browser

**Created and changed**

| Path | What |
| --- | --- |
| `frontend/src/router.tsx` | `/stories/:id` has children: the overview (index), `manuscript`, `write/:sceneId`, `outline`, and from 14c `beats` |
| `frontend/src/pages/StoryPage.tsx` | the shell: loads the story and, once it has it, the manuscript (`useManuscript`: a reload keeps the tree on screen while the new one comes); the header, the rail, and an `<Outlet>` with the editor context |
| `frontend/src/pages/editor/context.ts` | `EditorContext`: the story and `setStory`, the manuscript state, `reload`, `setChapters`; `useEditor()` |
| `frontend/src/components/EditorNav.tsx` | the rail: the parts of the book (writing a scene counts as the manuscript), and the book's size from the tree when it has loaded, from the story's counts until then; a `<progress>` towards the target. A row of tabs on a phone, a column on a desktop |
| `frontend/src/pages/editor/OverviewView.tsx` | the story form from the old story page, with a target length field (digits or empty; refused locally otherwise), and the cast below |
| `frontend/src/pages/editor/ManuscriptView.tsx` | chapters as cards with their scenes: arrow buttons to move either (one `PUT …/order` each), a chapter's title and summary edited in place, a scene added and opened at once, chapters and scenes deleted after a `ConfirmDialog`, a form to add a chapter |
| `frontend/src/pages/editor/WriteView.tsx` | one scene: title, the prose in a wide serif textarea, a live word and page count, the scene's place in the book and the scenes either side; saved `AUTOSAVE_DELAY_MS` after the last keystroke, on Ctrl+S, on the button, and when the page is left with changes pending; the scene's outline form under a `<details>` |
| `frontend/src/pages/editor/OutlineView.tsx` | every scene as a card (what happens, what it is for, where, whose eyes, tension), one card open for editing at a time |
| `frontend/src/components/SceneDetailsForm.tsx` | the outline form shared by the outline and the writing page; ids from `useId()` so several can sit on one page |
| `frontend/src/components/ConfirmDialog.tsx` | "delete for good?" as a native modal, reused by the manuscript |
| `frontend/src/lib/manuscript.ts`, `lib/words.ts` | the API functions; the pure helpers (`locateScene`, `moveItem`, `withScene`, `diffProse`, `diffSceneDetails`, `countWords`, `pagesOf` at 250 words a page, `percentOfTarget`) |
| `frontend/src/components/StoryCard.tsx` | "Open in the editor", with chapter and word counts |
| `frontend/src/content/site.ts` | every word of the editor; the home page's first button opens the shelf; My Stories' own description catches up |
| `frontend/src/content/icons.ts` | `pen`, `list`, `arrowUp`, `arrowDown` |
| `frontend/src/test/fake-api.ts` | answers every manuscript route with the same refusals as the server |
| `frontend/e2e/editor.spec.ts` | the editor journeys (see Verified); the stories, characters and relationships journeys answer the manuscript request and carry the story's new fields |

### How the editor is wired

```mermaid
flowchart LR
  shelf["/stories (card: Open in the editor)"] --> shell
  subgraph shell["/stories/:id · StoryPage (the shell)"]
    load["getStory once\ngetManuscript once"] --> ctx["EditorContext\n(story, chapters, reload, setChapters)"]
    ctx --> rail["EditorNav\ncounts from the tree"]
    ctx --> outlet["Outlet"]
  end
  outlet --> ov["Overview\nstory form + cast"]
  outlet --> ms["Manuscript\nchapters, scenes, order"]
  outlet --> wr["Write/:sceneId\nprose, autosave"]
  outlet --> ol["Outline\nscene cards"]
  outlet --> bt["Beat sheet\n15 beats, placement"]
  ov -- setStory --> ctx
  ms -- reload / setChapters --> ctx
  wr -- "setChapters(withScene)" --> ctx
  ol -- "setChapters(withScene)" --> ctx
```

### 14c · The beat sheet

**Created and changed**

| Path | What |
| --- | --- |
| `backend/db/migration/V5__story_beats.sql` | `story_beats`: one row per story and beat (`UNIQUE (story_id, beat)`, fifteen keys in the check), a note up to 5 000 characters, an optional scene held to the same story by a composite key that is cleared, not cascaded, when the scene goes |
| `backend/src/server/db/schema.integration.test.ts` | version 5, eleven tables; a V5 block |
| `backend/src/server/features/beats/*` | schemas (the fifteen keys; a save is a note, a scene, or both), errors (`invalid`, `not_found`, `scene_not_found`), repository (a save is one `INSERT … SELECT … ON CONFLICT DO UPDATE` that makes the row or changes only the fields given), service (a key off the list is "no such beat"), README |
| `backend/src/app/api/stories/[id]/beats/route.ts`, `…/beats/[beat]/route.ts` | `GET` the sheet; `PUT` and `DELETE` one beat |
| `frontend/src/content/beats.ts` | the fifteen beats in three acts: name, usual place as a share of the book, what it is for, an example from a public-domain novel, and a question for the writer; written for BookLife |
| `frontend/src/lib/beats.ts` | the API functions; `placeBeat()`: the chosen scene's middle in words over the target length (or the draft's length once longer), against the beat's usual range, as on time, early or late by so many points |
| `frontend/src/pages/editor/BeatsView.tsx` | the sheet: acts and beats from content, a "?" per beat whose tooltip (explanation, example, question) opens on hover, on keyboard focus and on a press, the writer's note and scene per beat, the placement sentence with a link to the scene, a progress line, and Clear |
| `frontend/src/components/EditorNav.tsx` | the fourth part; the counts panel is solid paper now, because its translucent version failed colour contrast over the photograph on a phone |

**Security built in with the step**

| Threat | Defence | Tested in |
| --- | --- | --- |
| A scene put in another story's chapter, or given another story's character; a beat tied to another story's scene | composite foreign keys on (chapter_id, story_id, account_id), (pov_character_id, story_id, account_id) and (scene_id, story_id, account_id); every query has `AND account_id = $n` | the schema test, the three repository integration tests |
| A reorder that smuggles in another story's row, drops one, or names one twice | the `valid` CTE: no row changes unless the list is exactly the parent's rows; the service refuses the shortfall | `chapters.repository.integration.test.ts`, `scenes.repository.integration.test.ts`, both services |
| SQL injection through prose, a note or an id | parameter binding only; ids must be UUIDs and beat keys on the list before any query; `sql-hygiene.test.ts` | every repository (seven injection strings), schemas, services |
| A word count set by hand | the column is generated; Postgres refuses the write | the schema test |
| Cross-site writes | `guardWrite()` / `refuseStranger()` on every write route, PUT included | all nine new route tests, live curl (403, 415) |
| Prose or a note rendered as markup | React text nodes only, in a textarea, in cards and in the tooltip | the view tests, the journeys |
| The website calling anything but its own API | `lib/manuscript.ts` and `lib/beats.ts` build every address as a full `/api/…` path through `lib/api.ts` | `security.test.ts` (it caught the first draft, which built paths from a prefix) |
| A request body larger than a scene could be | `SCENE_BODY_MAX` 200 000 characters, under the 256 KB body limit | `scenes.schemas.test.ts` |

**Verified**

- Backend `npm run check` with `TEST_DATABASE_URL`: typecheck, lint with
  zero warnings, 550 tests (57 files), statements 100 %, branches 99.3 %,
  functions 100 %, lines 100 %. The schema test at version 5 with the V4
  and V5 blocks; 13 chapters, 15 scenes and 10 beats repository tests
  against the Docker Postgres 17 (injection strings; reorders that drop,
  add, duplicate or borrow a row change nothing; a move into another
  story's chapter, a point of view and a beat's scene from another story
  refused naming the field; the generated count on create and update; the
  cascades and the cleared links).
- V4 and V5 applied with `npm run db:migrate` (`flyway info`: 1 to 5
  Success). V4 was applied, found wrong (`btrim` trims only spaces, so a
  body of tabs and newlines counted two words) and re-applied the same
  minute by dropping the two tables and the Flyway row by hand; it had run
  nowhere else and was not yet committed, so no migration in anyone's
  history changed.
- The API live, with a script against the running `next dev`: every
  manuscript route (201 with `Location`, the manuscript tree with counts,
  400s naming `title`, `position`, `tension`, `povCharacterId`,
  `chapterId`, `order`, `targetWords`; 403 and 415 from the guards; 404s
  for strangers; the recount on a patch; a move to another chapter; the
  reorders; the cascades; injection strings stored as text) and every beat
  route (the upsert making then changing a row, a scene from another story
  refused, an unknown key 404, the link cleared when the scene is deleted).
- Frontend `npm run check`: 286 tests (41 files), statements 96.9 %,
  branches 89.8 %, functions 97.1 %, lines 98.5 %; axe in jsdom on the
  rail, the scene form, each view with data and on the beat sheet with a
  tooltip open.
- In Claude's browser pane against the two dev servers and the real
  database: a test story started from the shelf and opened in the editor; a
  target of 1 000 saved (the rail: "0% of 1,000 target"); a chapter added;
  a scene added and opened; a sentence typed and saved by itself ("Saved.",
  13 words, the rail following, one PATCH in the network log, the row in
  Postgres with `word_count` 13); the outline card edited and saved; the
  beat sheet with all fifteen beats, the tooltip on hover, a note and a
  scene saved for the Catalyst with "Early by 5 points: the scene falls at
  5% of the book, before the usual 10%", the row in Postgres; the rail's
  fourth part. Zero horizontal overflow at 375 px on the manuscript, the
  writing page and the outline. No console errors. Both test stories were
  deleted afterwards (the cascades took their rows), and Rick's own story,
  which he was using while this was built, was not touched.
- `npm run e2e`: 51 passed, 2 skipped by design, 1 timeout (the phone
  characters journey, at 30 s under the load of the grown suite); that
  journey, the long editor journey and the two three-page axe sweeps are
  marked `test.slow()` and each passed on both devices when rerun
  (editor 6 passed, characters 6 passed). The journeys: from the shelf
  into the editor, a chapter and a scene made, the scene written and saved
  by itself, a second scene moved up, the outline edited, the chapter
  deleted after a confirmation; the beat sheet's tooltip on hover and on a
  press, a note and a scene saved with "Early by 5 points", another "On
  time", a beat cleared; axe with real colour contrast on the manuscript,
  the writing page, the outline and the beat sheet.

**Not verified**

- Firefox and Safari.
- `next build` with the new routes locally (CI's backend job runs it).
- The live site: unchanged on purpose (`main` is still phase 1).
- The whole journey suite green in one run after the last `test.slow()`
  marks (each file was rerun on its own; the next full run is CI's).
- The writing page with a very long scene (tens of thousands of words) and
  the manuscript with dozens of chapters; nothing paginates yet.
- Autosave while the backend is away for long: the words stay on screen
  with the refusal shown, but nothing queues them for later.

## Step 20 · Go-live: Neon, Render, and the website talking to the API

Rick said "go live" after step 14. The plan (the database on Neon, the
backend on Render, the website reaching it through a Vercel rewrite, the
live database starting empty by his choice, Git integration kept, service
`booklife-api`, the default rate limit) was presented and approved step by
step. The account steps were his; the migrations, the configuration, the
checks and the notes were Claude's. Everything stays at $0.

**Created and changed**

| Path or place | What |
| --- | --- |
| Neon project `booklife` (Rick's account) | Postgres 17.11 in `us-east-2`, free plan; connection strings in the git-ignored `backend/.env.neon.local` (`NEON_DIRECT_URL`, `NEON_POOLED_URL`), never in chat or a shell history |
| Flyway against Neon | run from the Docker image with a small Node runner in the session scratchpad that reads the direct string from that file; V1 to V5 applied in 3.4 s; `info` Success for all five |
| Render web service `booklife-api` (Rick's account) | free instance, Ohio, branch `main`, root `backend`, build `npm ci --include=dev && npm run build`, start `npm start`, health check `/api/health`; `NODE_ENV=production`, `NODE_VERSION=24`, `DATABASE_URL` (the pooled string), `CORS_ALLOWED_ORIGINS` (the Vercel addresses) |
| `frontend/vercel.json` | `/api/:path*` → `https://booklife-api.onrender.com/api/:path*`, before the catch-all; the CSP's `connect-src 'self'` unchanged |
| `frontend/src/test/security.test.ts` | pins both rewrites, and that exactly one leaves the site, to that one https address |
| `frontend/src/components/BackendNotice.tsx` | `autoRetry`: tries once more by itself after `WAKE_RETRY_MS` (8 s) with "Waking it up: trying again in a moment…"; the four pages pass it only on their first attempt |
| `frontend/src/content/site.ts` | the "out of reach" words say the workshop sleeps after a quiet spell and takes up to a minute to wake |
| `frontend/e2e/stories.spec.ts`, `playwright.config.ts` | the out-of-reach journey skips against a live address; a live run gets a 90 s test budget instead of 30 s |
| `brain/docs/*`, `brain/references/free-tier-limits.md`, `brain/architecture/overview.md` | the three guides say what is set up and where; Render's and Neon's limits re-checked on their own pages today |
| `main` | `dev` merged in (`455c976`), which deployed the website and rebuilt Render |

### Who talks to whom now

```mermaid
flowchart LR
  reader["reader's browser"] -- "https://booklife-webapp.vercel.app" --> vercel["Vercel (static site)"]
  vercel -- "rewrite /api/:path* (server side, same origin for the browser)" --> render["Render · booklife-api\nNext.js route handlers\nNODE_ENV=production"]
  render -- "DATABASE_URL (pooled, sslmode=require)" --> neon["Neon · booklife\nPostgres 17 · Flyway v5"]
  dev["Rick's PC"] -- "Flyway (Docker) with the direct string" --> neon
  github["GitHub · main"] -- "push" --> vercel
  github -- "push" --> render
```

The browser never sees Render's address: every call is to the site's own
`/api/...`, which Vercel forwards. That is why CORS is not in play, the
strict Content-Security-Policy stands as it was, and sign-in cookies, when
they come, will be first-party.

**Security checklist (from the hosting guide), as done**

| Check | Result |
| --- | --- |
| No secrets in git | the Neon file is under the `.env.*` ignore rule (`git check-ignore` confirmed); gitleaks ran on the push |
| `NODE_ENV=production` on the host | set; an unknown route answers plain JSON with no stack, path or hostname |
| `CORS_ALLOWED_ORIGINS` only our own addresses | a request with `Origin: https://evil.example` got no `Access-Control-Allow-Origin`; the site's own origin got one (and the rewrite makes it moot) |
| Health check from the host's address | `ok`, `schemaVersion` 5, database latency 2 to 3 ms |
| The rewrite in place and `/api/health` answering through the site | 30 s after the push to `main` |
| Rate limiting from outside | a burst of 140 parallel requests: about 120 answered 200, the rest 429 |
| Security headers on the API through the site | CSP, HSTS, nosniff and the rest present; `Cache-Control: no-store` |

**Verified**

- Neon after Flyway: 12 tables (the 11 plus Flyway's history), one row in
  the whole database (the seeded "Local writer"); the schema and health
  tests run against Neon itself, rolled back: 28 passed.
- Render before the merge (still the step 13 code from `main`): health
  200 with `schemaVersion` 5; `/api/stories` an empty list.
- Frontend `npm run check` with the rewrite and the notice: 290 tests,
  statements 97.0 %, branches 89.8 %, functions 97.1 %, lines 98.5 %.
  `npm run e2e` locally: 52 passed, 2 skipped, in one run.
- CI #29 on `5f348e0` green (#28 on `3c9ee80` was cancelled by the next
  push, as the workflow does).
- After the merge to `main`: the Vercel deploy live in 30 s (the site's own
  `/api/health` answering JSON), Render rebuilt in 50 s (a step 14 route
  answering JSON). A script through the site's own address: health, the
  `/stories` page, a story created, a target set, a chapter and a scene
  (13 words counted by Neon's generated column), a beat tied to the scene,
  the manuscript tree, the shelf; the same rows seen straight in Neon
  (`stories=1 scenes=1 word_count=13 beats=1`); the story deleted and its
  rows gone; 404 afterwards. Each call 77 to 153 ms once the host was warm;
  the first, 2.3 s.
- The journeys against the live address (`E2E_BASE_URL`): 46 passed on the
  first run with four phone timeouts at 30 s over the internet; with the
  90 s budget those four (three axe sweeps and the beat sheet) passed, so
  every journey passes live, 4 skipped by design (two always, the
  out-of-reach pair because the live site has a backend now).
- In Claude's browser pane on the live site: the shelf through the rewrite,
  and Rick's own first live story, "test", made minutes after the deploy,
  opened in the editor with the rail and all four parts.

**Not verified**

- Render waking from sleep through the rewrite, and the notice's own retry
  catching it: the host was awake throughout the checks. The first visit
  after a quiet quarter of an hour is the real test; if the notice shows
  and then the shelf appears a few seconds later, it worked.
- The live site on a phone in hand (only Playwright's phone emulation).
- Firefox and Safari.
- Vercel preview deploys talking to the API (the `*.vercel.app` preview
  origins are in `CORS_ALLOWED_ORIGINS`, but previews build `vercel.json`
  too, so the rewrite covers them; not tried).

## Step 21 · Title case everywhere, and a brighter mist

Rick's two requests after go-live, sent mid-session with a screenshot of
the live editor's heading over the forest: the mist behind headings and
names needed more contrast, and every title and heading should be in title
case with only the unimportant words (a, the, of…) left lower-case, across
the app and from now on. One commit on `dev` (`351b677`), merged to `main`.

**Created and changed**

| Path | What |
| --- | --- |
| `frontend/src/lib/text.ts` | `titleCase()`: capitalises every word except the small ones (`SMALL_WORDS`: articles, conjunctions, short prepositions), which stay lower-case unless they begin or end the title or follow a separator (a colon, a dash, a middle dot); a word spelt with a capital inside it (BookLife, AI) is left alone; hyphenated words capitalise each part; whitespace, punctuation and quotes stay where they were |
| `frontend/src/content/site.ts`, `content/beats.ts` | 36 heading strings rewritten by a script running the same rule: "The Shelf", "Start a New Story", "The Workshop Is Out of Reach", "Delete This Story for Good?", "Act One · The World as It Is", "Dark Night of the Soul", "Beat Sheet"… |
| `frontend/src/content/headings.test.ts` | the rule, held: every `heading`, `headline`, `eyebrow` and `name` in the content, the nav labels, the journey titles and the fifteen beat names must equal their own `titleCase()`; 60-odd cases, one per heading, so a new heading that breaks the rule names itself |
| `frontend/src/lib/manuscript.ts` | `chapterLabel()` and `sceneLabel()` return the typed title in title case, so every view that names a chapter or a scene follows; the stored text stays as typed |
| `frontend/src/components/StoryCard.tsx`, `pages/StoryPage.tsx`, `pages/editor/BeatsView.tsx` | the story's title on the card and in the editor's heading, and the scene pick list, through the same function |
| `frontend/src/styles/global.css` | `.mist::before`: the white radial gradient's stops raised from 0.56 / 0.38 / 0.12 to 0.88 / 0.74 / 0.30, so the haze behind a heading is a good deal brighter while still fading to nothing at the edge |
| `CLAUDE.md` | the rule in the working agreements |
| tests and journeys | expectations brought up to the new casing; where a test typed a lower-case or hostile title, it now expects the cased text and still proves it is text, not markup ("<Img Src=x Onerror=alert(1)>" with no `img` in the page) |

**Verified**

- Frontend `npm run check`: 380 tests (43 files), statements 97.0 %,
  branches 90.0 %, functions 97.1 %, lines 98.5 %. The new `text.test.ts`
  covers the small words, the ends of a title, separators, words spelt on
  purpose, hyphens, quotes and idempotence.
- `npm run e2e`: the full suite ran with five journeys still expecting
  the old casing; those five expectations were brought up and the editor
  and stories journeys rerun: 14 passed (the beat sheet journey marked
  `test.slow()` for the phone, as the long editor journey is).
- In the browser pane on the local site: the shelf with the brighter mist
  behind "The Shelf", "Start a New Story", and Rick's "huhuhu" shown as
  "Huhuhu" while the database still holds "huhuhu".

**Not verified**

- The whole suite green in one run after the five fixes (each affected
  file passed alone; CI's run on `351b677` is the one-run proof).
- The live site after the merge: the deploy was not watched this time.

### 21b · The back links, and the haze pushed further

Rick's second screenshot, of the live shelf: the contrast was still short,
and the "← The workshop" back link was not in title case. The back link
sat on the bare photograph, outside any `.mist`, which is why no amount of
haze reached it.

| Path | What |
| --- | --- |
| `frontend/src/styles/global.css` | `.mist::before` raised again, to 0.97 / 0.92 / 0.60 with the blur tightened from 34 px to 26 px, so the haze behind a heading is a soft near-white panel rather than a glow |
| `frontend/src/pages/StoriesPage.tsx`, `StoryPage.tsx`, `CharacterPage.tsx`, `CharactersPage.tsx`, `editor/WriteView.tsx` | the back links carry `mist` too |
| `frontend/src/content/site.ts`, `StoriesPage.tsx` | "The Workshop", "The Shelf", "The Story", "The Manuscript" |
| `frontend/src/content/headings.test.ts` | `back` keys are held to the rule as well |

Verified: frontend check 383 tests green; the whole journey suite in one run,
52 passed and 2 skipped, axe with real colour contrast included; the local shelf in the browser pane with the
back link inside the haze.

### 21c · The eyebrow inside the haze (2026-10-05)

Rick's screenshot of the live home page in a wide window: "A writer's
workshop" sat on the left edge of the mist, its first words over the moss.
The eyebrow is the smallest text on the photo and it begins every block,
which is the corner a centred radial haze reaches least. One commit
(`16c3f6d`), merged to `main` with step 15b.

| Path | What |
| --- | --- |
| `frontend/src/styles/global.css` | `.mist::before` reaches further left and up (`inset: -4rem -1rem -3.5rem -3.5rem`; the left side can never cause a sideways scroll, the right still stays inside the gutter), its centre sits a little higher (45% 44%) and it holds bright further out (0.93 to 55%, 0.70 at 80%, clear at 94%); `.mist .eyebrow` takes blue-700 (8.4:1 on the mist's white) and a denser halo of its own, close around the letters |
| `frontend/src/content/site.ts`, `e2e/journeys.spec.ts` | "Seven tools to start with", now that Worldbuilding is one |

Verified: in the browser pane on the local site at 1024 and 1440 wide (the
eyebrow inside the haze at both) and on a 375 px phone; no sideways scroll
at either size; the whole journey suite with axe's real colour contrast,
62 passed and 2 skipped, in one run. Not verified: the live page by eye
after the deploy (the pane was hidden by then).

## Step 22 · The shelf named after the writer

Rick's request at the end of the go-live session: "Natahlia’s Stories"
rather than "My Stories", from whoever is signed in. Sign-in is phase 3,
but the seeded account already has a name, so the name is the writer's
from today, and sign-in later only changes whose account it is. The plan
was presented and Rick said "go".

**Created and changed**

| Path | What |
| --- | --- |
| `backend/src/server/features/accounts/*` | schemas (`displayName`, 1 to 80 characters, trimmed; V1's limit), errors (`invalid`, `not_found`), repository (two queries: read the account, change its name), service, README |
| `backend/src/app/api/account/route.ts` | `GET` the current account; `PATCH` its name, behind the write guards |
| `frontend/src/lib/account.ts` | the API functions; `possessive()` ("Natahlia’s", "James’"), `isDefaultName()` (the seeded "Local writer" counts as none), `storiesTitle()` ("Natahlia’s Stories" through `titleCase()`, "My Stories" until there is a name) |
| `frontend/src/components/AccountProvider.tsx`, `account-context.ts` | the account loaded once for the whole site, and the hooks every label reads: `useAccount()`, `useStoriesTitle()`, `useToolName()` (the hooks in their own file, as React's fast refresh wants a component file to export only components) |
| `frontend/src/components/AppShell.tsx`, `ToolCard.tsx`, `pages/StoriesPage.tsx`, `pages/StoryPage.tsx` | the provider around the shell; the Workshop menu, the phone sheet, the footer, the home page card and the shelf's eyebrow all say the writer's shelf |
| `frontend/src/components/YourName.tsx` | the line on the shelf: "This shelf has no name yet. Put your name on it", or "Writing as Natahlia. Change your name"; a small form with the one field; a blank name refused on the spot, the server's refusal shown otherwise |
| `frontend/src/content/site.ts` | the words (`stories.you`) |
| `frontend/src/test/fake-api.ts`, `e2e/helpers.ts` | `/api/account` answered in the unit fakes and in every journey's fake (`answerAccount()`); a static host's 404 for it allowed by default, since every page now asks |
| `backend/src/server/features/README.md` | `accounts` done |

### Where the name flows

```mermaid
flowchart LR
  db["accounts.display_name\n(Neon / local Postgres)"] -- "GET /api/account" --> provider["AccountProvider\n(once, in the shell)"]
  provider --> ctx["account-context\nuseStoriesTitle · useToolName"]
  ctx --> menu["Workshop menu · phone sheet · footer"]
  ctx --> card["home page card"]
  ctx --> shelf["shelf eyebrow"]
  form["YourName (the shelf)"] -- "PATCH /api/account" --> db
  form -- setAccount --> provider
```

**Security built in with the step**

| Threat | Defence | Tested in |
| --- | --- | --- |
| A name rendered as markup, in a heading, a menu or a card | React text nodes only; `titleCase()` only changes letter case | `account.test.ts`, `YourName.test.tsx` (a `<b>` name shows as text) |
| Another account renamed | the route names the account from `current-account.ts`; the SQL takes the id as a parameter and changes one row | `accounts.repository.integration.test.ts` (a second account untouched) |
| Cross-site writes, wrong types, oversized names, unknown keys | `guardWrite()`; the strict zod schema; the table's own `CHECK` | the route, schema and integration tests |

**Verified**

- Backend `npm run check` with `TEST_DATABASE_URL`: 577 tests (62 files),
  statements and lines 100 %, branches 99.3 %; 5 repository tests against
  the Docker Postgres 17, rolled back (the seeded account keeps its name).
- Frontend `npm run check`: 399 tests (46 files), statements 97.2 %,
  branches 90.3 %, functions 97.1 %, lines 98.6 %.
- In the browser pane on the local site against the real backend: the
  shelf said "This shelf has no name yet"; "Natahlia" typed and saved
  (PATCH 200); the eyebrow and all three menu links read "Natahlia’s
  Stories" at once, "Writing as Natahlia. Change your name. Saved." under
  the heading. The local account's name was put back to "Local writer"
  afterwards.
- `npm run e2e`: 54 passed, 2 skipped by design, in one run, with a new journey
  in `stories.spec.ts` that puts a name on the shelf, sees the eyebrow, the
  Workshop menu and the footer follow, and has a blank name refused.

## Step 15 · Worldbuilding

The step the go-live notes left next. V1 made `worlds`, `world_entries`
(everything inside a world, by kind, nested) and `stories.world_id` on the
first day, and nothing had written to them since. The plan (15a the
migration and the API, 15b the pages, 15c live and the notes; decisions on
the kinds, worlds belonging to the writer, maps as words for now, what a
delete does, and what is left for later) was presented and Rick said "go",
then "continue through all of 15". Three commits on `dev`, one per part,
and the mist fix between them.

### 15a · Migration V6 and the API

**Created and changed**

| Path | What |
| --- | --- |
| `backend/db/migration/V6__world_entries.sql` | reshapes `world_entries` while it is empty everywhere: the parent key becomes `(parent_id, world_id, account_id)` against a new unique key, so a parent is always in the same world (`world_entries_parent_fkey`, still `SET NULL (parent_id)`); a `BEFORE UPDATE OF parent_id` trigger, `world_entries_no_loops`, walks up from the new parent and refuses a move that would put an entry inside itself, after taking the world's row with `FOR NO KEY UPDATE` so two moves at once cannot cross; the kinds lose `scene` and gain `faction`, `creature`, `object` and `language`; the constraints the code translates are renamed (`world_entries_world_fkey`, `world_entries_not_own_parent`) |
| `backend/src/server/db/schema.integration.test.ts` | version 6; the updated_at check now names its trigger (V6 adds a second BEFORE UPDATE one); a V6 block: the ten kinds and no others, a parent from another world refused in and on a move, a loop refused near and far with a code and constraint the code can read, the cascades, the constraint names, and a race: two connections cross-move two entries, the second waits on the lock (seen in `pg_stat_activity`) and is then refused. With the lock taken out of the function the race test fails, which is the proof it tests the lock |
| `backend/src/server/features/worlds/*` | schemas (name 1 to 120 trimmed, description to 20 000, rules to 50 000; V1's limits), errors (`invalid`, `not_found`), repository (six queries; every read counts the entries and the stories with two scalar subqueries; `stories()` lists those set in the world, put-away last), service, README |
| `backend/src/server/features/world-entries/*` | schemas (the kinds, name, summary to 2 000, body to 100 000, `parentId` a UUID or null), errors (`invalid`, `not_found`, `parent_not_found`, `loop`), repository (the list without the write-ups; create is an `INSERT … SELECT` from the world row, so no row means no such world before the parent key has a say; the two refusals translated by constraint name), service, README |
| `backend/src/app/api/worlds/route.ts`, `worlds/[id]/route.ts` | `GET/POST /api/worlds`; `GET` (the world and its stories), `PATCH`, `DELETE /api/worlds/:id` |
| `backend/src/app/api/worlds/[id]/entries/route.ts`, `entries/[id]/route.ts` | `GET/POST /api/worlds/:id/entries`; `GET/PATCH/DELETE /api/entries/:id` |
| `backend/src/server/features/README.md` | the stale `settings` / `story_settings` row replaced by `worlds` and `world-entries`, both done |

### Where the rules live

```mermaid
erDiagram
  accounts ||--o{ worlds : "account_id"
  worlds ||--o{ world_entries : "world_id, account_id (CASCADE)"
  world_entries |o--o{ world_entries : "parent_id, world_id, account_id (SET NULL)"
  worlds |o--o{ stories : "world_id, account_id (SET NULL)"
  worlds {
    uuid id PK
    text name "1..120"
    text description "<= 20000"
    text rules "<= 50000"
  }
  world_entries {
    uuid id PK
    uuid parent_id FK "same world; never itself or below itself (trigger)"
    text kind "10 kinds (V6)"
    text name "1..120"
    text summary "<= 2000"
    text body "<= 100000"
    uuid art_asset_id FK "unused until Art Grab"
  }
```

As with the manuscript, the code's share is small. The tables hold every
rule (a parent in the same world, no loops, the kinds, the lengths, what a
delete clears); the services validate and the repositories translate.

### 15b · Worldbuilding in the browser

**Created and changed**

| Path | What |
| --- | --- |
| `frontend/src/content/site.ts` | Worldbuilding as a live tool (`slug: 'worlds'`, the globe icon, stage planning); the roadmap's Worldbuilding Toolkit gets its page; `entryKinds` (a location is shown as "Place"); every word of the three pages and of the story's World section, headings in title case |
| `frontend/src/content/icons.ts`, `headings.test.ts` | `globe`; the new headings held to the rule |
| `frontend/src/lib/worlds.ts`, `lib/world-entries.ts` | the API functions, the forms' drafts and diffs (only what changed is sent; the top of the world is `''` in a form and `null` on the wire), the counts' wording |
| `frontend/src/lib/world-tree.ts` | pure: `buildTree` (siblings by name, an entry with a missing parent at the top, a loop shown rather than lost and never walked forever), `flatten` with depths, `descendantsOf`, `possibleParents` (the same rule as V6, so a form never offers a refused move), `pathTo` |
| `frontend/src/pages/WorldsPage.tsx`, `components/WorldCard.tsx` | `/worlds`: the worlds, newest edit first, each card a link with the first lines of its description and its counts; begin a new one |
| `frontend/src/pages/WorldPage.tsx`, `components/WorldEntriesSection.tsx` | `/worlds/:id`: the name, description and rules; What Is in It as a tree (nested lists under a guide line), a filter by kind that lists the matches flat with "in The Archipelago › Gont"; Add an Entry with name, kind and Inside (indented by depth; the kind and place stay for the next one); Stories Set Here; delete after a `ConfirmDialog` that says the stories stay |
| `frontend/src/pages/EntryPage.tsx` | `/worlds/:id/entries/:entryId`: the kind as eyebrow, the path as links ("Where it sits"), name, kind, Inside (`possibleParents`), summary, notes; Inside It; delete that says what moves up; an entry reached under the wrong world is not there |
| `frontend/src/components/StoryWorldSection.tsx`, `pages/editor/OverviewView.tsx` | The World on a story's overview: no world or one of the writer's, saved the moment it changes (`PATCH /api/stories/:id { worldId }`, the editor's story updated), a link into the chosen world and one to build a new world |
| `frontend/src/router.tsx` | `worlds`, `worlds/:id`, `worlds/:id/entries/:entryId`, before the placeholder |
| `frontend/src/test/fake-api.ts` | worlds and entries in memory, with V6's two refusals; a story's `worldId` checked |
| `frontend/e2e/worlds.spec.ts`, `e2e/helpers.ts` | three journeys (see Verified); `answerWorlds()` for the journeys whose overview now asks for the worlds |

### How the pages fit

```mermaid
flowchart LR
  menu["Workshop menu · home card"] --> list["/worlds\nWorldsPage"]
  list -- "card" --> world
  subgraph world["/worlds/:id · WorldPage"]
    load["getWorld + listEntries\n(together)"] --> form["the world's form"]
    load --> tree["WorldEntriesSection\nbuildTree · filter · add"]
    load --> here["Stories Set Here"]
  end
  tree -- "entry link" --> entry["/worlds/:id/entries/:entryId\nEntryPage\npathTo · possibleParents"]
  entry -- "path links, Inside It" --> entry
  here -- "story link" --> overview["/stories/:id overview"]
  overview -- "StoryWorldSection\nPATCH worldId" --> stories[("stories.world_id")]
  overview -- "Open the world" --> world
```

**Security built in with the step**

| Threat | Defence | Tested in |
| --- | --- | --- |
| An entry put inside another world's entry, or another account's | the composite key `(parent_id, world_id, account_id)`; every query has `AND account_id = $n` | the schema test, `world-entries.repository.integration.test.ts`, the live round trip |
| A loop that would hang a page or a query | the trigger refuses it in the database, with the world's row locked against a crossing move; the page's tree walks keep a visited set; the form never offers a refused move | the schema test (the race included), the repository test, `world-tree.test.ts`, the journeys |
| SQL injection through a name, a summary, the rules or an id | parameter binding only; ids must be UUIDs before any query; `sql-hygiene.test.ts` | both repositories (seven injection strings each), the schemas, the services |
| Cross-site writes, wrong types, unknown keys, oversized bodies | `guardWrite()` / `refuseStranger()` on every write route; strict zod schemas; the tables' checks | the four route tests (403, 415, 400 for broken and for 300 KB JSON), the schema tests |
| A 500 telling a stranger about the inside | `publicMessage()` answers only the fallback in production | `worlds/route.test.ts` with `NODE_ENV=production` stubbed |
| Names or notes rendered as markup | React text nodes only; `titleCase()` changes letter case and nothing else | the page tests |
| The website calling anything but its own API | `lib/worlds.ts` and `lib/world-entries.ts` build every address as a full `/api/…` path, ids through `encodeURIComponent` | `security.test.ts`, the lib tests (`../stories` stays an escaped id) |

### 15c · Live

V6 went to Neon at 02:58 UTC, read-only checks first (Neon at version 5,
no worlds, no entries). Rick had merged 15a to `main` as PR #9 a few
minutes before, so Render ran code that expected V6 against a V5 database
for those minutes. Nothing a visitor could reach used it: the site had no
worlds pages yet, and the new routes were the only code touching the
changed table. `dev` was then merged to `main` again (`146520a`) with 15b
and the mist fix.

**Verified**

- Backend `npm run check` with `TEST_DATABASE_URL`: typecheck, lint with
  zero warnings, 705 tests (74 files), statements, functions and lines
  100 %, branches 99.4 %. Against the Docker Postgres 17: the schema test
  at version 6 (33 tests, the V6 block and the race), 7 worlds and 9
  world-entries repository tests, rolled back.
- V6 applied locally with `npm run db:migrate`; it was then edited once
  before any commit (the self-parent case left to the check constraint, so
  the old test's "check" message still holds) and re-applied by rewinding
  the local database by hand; it had run nowhere else.
- Frontend `npm run check`: 489 tests (54 files), statements 97.5 %,
  branches 91.1 %, functions 97.4 %, lines 98.8 %; axe in jsdom on all
  three pages loaded, and on their out-of-reach states.
- `npm run e2e`: 62 passed and 2 skipped by design, in one run, with the
  three worldbuilding journeys on a phone and a desktop: a world begun from
  the list and opened from its card; rules saved, a region and a town
  inside it, axe with real colour contrast, the town's path, the region
  unable to move inside its own town, the region deleted and the town at
  the top; a story set in a world from its overview and listed by the
  world. `/worlds` joined the colour-contrast sweep.
- In the browser pane against the local servers and database: a test
  world, an entry, one nested inside it, a culture; the tree with its
  guide line; Gont's Inside offering only the top; The Kargs' path and
  indented choices. The test world deleted afterwards (0 worlds, 0
  entries); Rick's stories untouched.
- Neon after Flyway: V6 Success, the five constraints and the
  `world_entries_no_loops` trigger present. The live API: `schemaVersion`
  6. The site carried the new pages 40 s after the push. A script through
  the site's own address: two test worlds, an entry and one inside it, a
  loop refused by the trigger, a parent from the other world refused by
  the key, the dropped `scene` kind refused, the counts, a delete lifting
  the town; both test worlds deleted and none left. The live `/worlds` page
  in the browser pane, reading the live API.

**Not verified**

- CI on the three pushes (`2ee3fee`, `8a7ac89`, the notes) and on `main`'s
  merges: not looked at.
- `next build` with the new routes locally (CI's backend job runs it; Render
  built 15a without complaint, since its health answered).
- Firefox and Safari; a real phone.
- A world with hundreds of entries: the tree renders every one, and
  nothing paginates or collapses yet.
- The live site's new pages by eye: the browser pane was hidden, so only
  the page's text was read.

## Step 16 · Goals

The step the worldbuilding notes left next, planned at the end of that
session and saved for this one. The plan (16a the record and the API, 16b
the page, 16c live and the notes; decisions on what counts, whose goals
they are, whose day it is, and where history starts) was presented again
with one change: the counting moved from the scenes service into a
trigger, since Postgres already counts a scene's words itself. Rick said
"go ahead with all of it".

### 16a · Migration V7, the writer's zone, and the Goals API

**Created and changed**

| Path | What |
| --- | --- |
| `backend/db/migration/V7__writing_days.sql` | `writing_days` (one row per account and local date, `words_added` never negative, `writing_days_account_day_key` for the upsert, the usual id, timestamps and `updated_at` trigger); `accounts` gains `time_zone` (`'UTC'` until the browser says, 1 to 64 characters), `daily_word_target` (1 to 100 000) and `weekly_word_target` (1 to 700 000), both NULL until set; `accounts_time_zone_known`, a trigger that lets in only a name from `pg_timezone_names` (a CHECK cannot ask, and `AT TIME ZONE` alone would take `EST` or `UTC+5`); `scenes_count_words`, an `AFTER INSERT OR UPDATE OF body` trigger on `scenes` that adds a save's gain in the generated `word_count` to the writer's day, computed as `(now() AT TIME ZONE accounts.time_zone)::date` |
| `backend/src/server/db/schema.integration.test.ts` | version 7, twelve tables; a V7 block: the zone's default and its refusals (unknown names, POSIX strings, padding, hostile text) with a code and constraint name the code reads, the targets' bounds, words added counted and words cut ignored (a title change, `SET body = body`, an empty scene and a deleted one add nothing), the day where the writer is (Kiritimati and Pago Pago, always one or two dates apart), one row per day, the names, and two saves at once on two connections: the second waits on the first's new row, then both count |
| `backend/src/server/features/accounts/*`, `app/api/account/route.ts` | `timeZone` on the account; `PATCH /api/account` takes it (shape checked by zod, existence by the trigger, translated to `invalid` on `timeZone`); the update keeps its one statement with `COALESCE` |
| `backend/src/server/features/goals/*` | schemas (either target or both, whole words in V7's bounds, or null), errors, `goals.days.ts` (pure: days as `YYYY-MM-DD`, weeks from Monday, the thirty days with the gaps filled, `summarize`), repository (four queries: the settings with today in the writer's zone, the days between two dates as text, the streak, the targets), service, README |
| `backend/src/app/api/goals/route.ts` | `GET /api/goals` (today, the week, the streak, thirty days); `PATCH /api/goals` (the targets), answered with the same picture |
| `frontend/src/lib/account.ts`, `components/AccountProvider.tsx` | `timeZone` on the account, `updateTimeZone`, `browserTimeZone()`; the provider sends the browser's zone once when the account has another, and keeps the old one if the server refuses |
| `frontend/src/test/fake-api.ts`, `e2e/helpers.ts` | the account's zone in both fakes; a PATCH of the zone answered |

### Where a day's words come from

```mermaid
flowchart LR
  browser["Browser\nIntl time zone"] -- "AccountProvider\nPATCH /api/account { timeZone }\n(once, when it differs)" --> zone[("accounts.time_zone\nonly names Postgres knows")]
  write["WriteView\nsaves the scene"] -- "PATCH /api/scenes/:id { body }" --> scenes[("scenes.body\nword_count generated")]
  scenes -- "AFTER UPDATE OF body\nscenes_count_words\nnew − old, when > 0" --> days[("writing_days\naccount, local date, words_added")]
  zone -. "which date is today" .-> days
  days -- "GET /api/goals\nsettings · days · streak" --> page["/goals\nGoalsPage"]
  page -- "PATCH /api/goals\n{ dailyTarget, weeklyTarget }" --> targets[("accounts.daily_word_target\naccounts.weekly_word_target")]
  targets -- "the streak's threshold" --> page
```

The streak is one query: each met day plus its rank from the newest is the
same date along an unbroken run, so the run the newest day belongs to is a
single group; it counts only while that day is today or yesterday. With no
daily target, a day with one word counts.

### 16b · The Goals page

**Created and changed**

| Path | What |
| --- | --- |
| `frontend/src/content/site.ts`, `content/headings.test.ts` | Goals as a live tool (features rewritten to what exists); every word of the page in `goals`, headings in title case and held to it |
| `frontend/src/lib/goals.ts` | the API functions; pure: days said in full and in short with fixed English names (no locale, no zone), word counts, `progress`, `todayCounts`, `recentTotals`, the targets form (`parseTarget` takes "1,667", refuses "2.5" and "lots"; `targetsPatch` sends only what changed, null to take a target away), `niceScale` (steps of 1, 2, 2.5 or 5 times a power of ten, never under one word, the baseline alone for an empty chart), `column` (a bar's path: 4px top corners, a square foot) |
| `frontend/src/components/GoalsChart.tsx` | the thirty days in plain SVG drawn at the box's measured width (a `ResizeObserver`; the SVG sits out of the flow so it never props the box open on a phone): bars at most 24px with 2px air between, one baseline, hairline grid, the daily target as a violet line with its number, today and every seventh day named underneath, a tooltip on hover over the whole slot, the totals (thirty days, best day, days with words), and every day in a table under a disclosure, newest first, with whether the target was met |
| `frontend/src/pages/GoalsPage.tsx` | `/goals`: Today, This Week and Streak as tiles (a large number, a meter whose track is a paler step of its blue, what is left or that it is done), the chart, Your Targets (two fields, errors named per field), How It Counts (only words added, the zone, when counting began); reads the goals again if the site has just told the server a new zone |
| `frontend/src/router.tsx` | `goals` ahead of the placeholder |
| `frontend/src/test/fake-api.ts` | `makeGoals()` and `/api/goals` with the real route's refusals |
| `frontend/e2e/goals.spec.ts`, `e2e/a11y.spec.ts` | two journeys (see Verified); `/goals` joins the colour-contrast sweep |
| `frontend/src/router.test.ts`, `pages/ToolPage.test.tsx`, `e2e/journeys.spec.ts` | `goals` in the route order; the placeholder and deep-link examples moved to Rhyme Helper (React Router matches without regard to case, so `/Goals` now opens the real page, as `/Worlds` does) |

**Security built in with the step**

| Threat | Defence | Tested in |
| --- | --- | --- |
| A time zone used to inject SQL, or a POSIX string that would shift days oddly | zod allows letters, digits and `_+-/` only, to 64; the trigger allows only names in `pg_timezone_names`; the value is a parameter | `accounts.schemas.test.ts`, the schema test, `accounts.repository.integration.test.ts` (hostile strings refused, the old zone kept) |
| Another account's words counted, read or targeted | the trigger takes the account from the scene's own row; every goals query names the account | the schema test (a stranger's scene), `goals.repository.integration.test.ts` |
| Words counted twice, or lost, when two saves land together | one upsert on `writing_days_account_day_key`; the second waits for the first's row | the schema test's two-connection race |
| Wrong types, fractions, huge or negative targets, unknown keys | the strict zod schema; the table's checks; the form's own parse | the schema, route, service and page tests |
| Hostile text where a date belongs | dates travel as parameters cast to `date`, and Postgres refuses them | `goals.repository.integration.test.ts` |
| Cross-site writes, oversized bodies | `guardWrite()` on `PATCH /api/goals` and `/api/account` | the two route tests (403, 415, 400 for broken and for 300 KB JSON) |
| A 500 telling a stranger about the inside | `publicMessage()` | `goals/route.test.ts` with `NODE_ENV=production` stubbed |

### 16c · Live

V7 went to Neon first, minutes before anything of step 16 reached `main`
this time: the new code reads `accounts.time_zone`, so Render on a V6
database would have answered every `/api/account` with an error. Claude
Code's safety check refused the Neon steps twice (a Flyway `info` as
"Production Reads", the `migrate` as "Production Deploy") until Rick wrote
out the action in chat: "apply migration V7 to Neon, then merge dev into
main". Flyway ran from its Docker image with the direct string read from
the git-ignored `backend/.env.neon.local` and passed only through
environment variables. `dev` was then merged to `main` (`6e29209`), and
the API answered `/api/goals` about 45 seconds after the push.

**Verified**

- Backend `npm run check` with `TEST_DATABASE_URL`: typecheck, lint with
  zero warnings, 765 tests (80 files), statements, functions and lines
  100 %, branches 99.5 %. Against the Docker Postgres 17: the schema test
  at version 7 (40 tests, the V7 block and its race included), 9 goals and
  7 accounts repository tests, rolled back.
- V7 applied locally with `npm run db:migrate` (6 → 7 in 75 ms); the local
  API answered `schemaVersion` 7 and the new `/api/goals`.
- Frontend `npm run check`: 542 tests (57 files), statements 97.7 %,
  branches 91.8 %, functions 97.6 %, lines 98.9 %; the provider's zone sync
  at 100 % of its branches.
- `npm run e2e` after 16a: 62 passed, 2 skipped by design. After 16b, the
  whole suite: 66 passed and 2 failed (the deep-link journey still used
  `/goals` as a placeholder); moved to `/rhymes`, `journeys.spec.ts` then
  passed in full (18). The goals and accessibility journeys together: 18
  passed, `/goals` with real colour contrast on a phone and a desktop.
- In the browser pane against the local servers and database: the first
  page load sent one `PATCH /api/account` and the local writer's zone
  became `America/Chicago`; `/goals` empty, then with twelve test days
  added by hand (the streak 4, then 3 once a 500 target made 1 October's
  180 words fall short), the targets set through the form, the chart at
  296 px on a phone with no sideways scroll and at 884 px on a desktop, the
  target line and the tooltip. A script through the local API: a test
  scene of 12 words made today 12; cut to 2 words, still 12; 5 more, 17;
  the story deleted, still 17. Then every test row, the 17 words and both
  targets removed by hand: the local writer has no days and no targets,
  as before; the zone stays `America/Chicago`.

- The whole journey suite again after the fix: 68 passed, 2 skipped by
  design.
- Neon before: version 6, no `writing_days`, one account, `America/Chicago`
  in its zone list. Neon after Flyway (6 → 7 in 0.6 s): version 7,
  `writing_days` empty, the three columns on `accounts` (the live writer at
  UTC with no targets), the three triggers and the four constraints.
- The live site, through its own address, writing no words: health at
  `schemaVersion` 7; `/api/goals` with today, a Monday week start, thirty
  days; the targets set to 750 and 4,000 and put back to none; a target of
  0 refused (400, on `dailyTarget`); an unknown zone refused by Neon's
  trigger (400, on `timeZone`) with the zone unchanged; a cross-site
  write refused (403). The live `/goals` in the browser pane: the page,
  no console errors, and the live writer's zone set to `America/Chicago`
  by the pane's first visit, which the page then showed.

**Not verified**

- CI on `c1b2646`, `6fe6093`, the notes and `main`'s merge.
- The live chart with bars: the live writer has written nothing since V7.
- Typing in the editor and watching Today change in the browser: the save
  path was driven through the API instead, with the same route and
  trigger.
- Midnight itself: the day boundary is proven with two zones a day apart,
  not by waiting for one to turn.
- Firefox and Safari; a real phone.

## Step 17a · Rhyme Helper taken out

Rick, after Goals went live: "remove rhyme helper from the app". It had
only ever been a placeholder page and a roadmap item, so nothing in the
database or the API knew about it.

**Changed**

| Path | What |
| --- | --- |
| `frontend/src/content/site.ts` | the tool, its roadmap item and the About page's line about rhymes removed; the home page says six tools, the About page twenty-two |
| `frontend/src/content/icons.ts` | `music`, used by nothing else, removed |
| `frontend/src/content/site.test.ts` | the two counts held to what the pages say; no "rhyme" anywhere in the content |
| `frontend/src/components/ToolCard.test.tsx`, `pages/ToolPage.test.tsx`, `test/a11y.test.tsx`, `e2e/journeys.spec.ts`, `e2e/a11y.spec.ts` | the placeholder examples now use Art Grab (`/art`); `/rhymes` joins the not-found cases; the home page has six cards |
| `frontend/src/router.tsx`, `README.md`, `brain/docs/end-to-end-process.md` | the comments and the plan no longer name it; the README's status line brought up to date |

**Verified**

- Frontend `npm run check`: 542 tests (57 files), statements 97.7 %,
  branches 91.8 %.
- The whole journey suite against a fresh build: 68 passed, 2 skipped by
  design (first `journeys.spec.ts` and `a11y.spec.ts` alone: 32 passed,
  2 skipped, `/art` with real colour contrast on a phone and a desktop).
- In the browser pane, local: six cards on the home page, "Six tools to
  start with", the About page at twenty-two with no mention of rhymes,
  `/rhymes` the not-found page.

**Not verified**

- CI.

## Step 17 · Notebook

Next on the list once Rhyme Helper was out (17a). The plan (17b the
database and the API, 17c the pages and Jot, 17d live; decisions on whose
notes they are, tags, English search, what deleting a story does, and no
web clipper) was presented and Rick said "go". Art Grab, the other half of
step 17 on the checklist, waits: it needs somewhere to keep files, which
has to be checked against the free-tier rule first.

### 17b · Migration V8 and the API

**Created and changed**

| Path | What |
| --- | --- |
| `backend/db/migration/V8__notes.sql` | `notes`: title (to 200), body (to 50 000), source (to 2 000), `tags TEXT[]`, an optional story by the composite key `notes_story_fkey` (`SET NULL (story_id)`), `notes_not_empty` (a title or a body with more than spaces), `notes_tags_check` through the IMMUTABLE `notes_tags_are_clean()` (each tag lowercased, trimmed, single-spaced, 1 to 40 characters, no commas, no repeats, 20 at most, no NULLs); `search`, a generated `tsvector` in English, the title weighted A, the body B, the source C; GIN indexes on `search` and on `tags`; the account's newest-first index; the `updated_at` trigger |
| `backend/src/server/db/schema.integration.test.ts` | version 8, thirteen tables; a V8 block: something written, every bound, clean tags only, the story in the same account and kept off when the story goes, English search (word forms, a phrase, a word left out, OR, stop words alone match nothing, part of a word matches nothing, hostile text only ever a query), the index following every change to the text, the tag filter, the names |
| `backend/src/server/features/notes/*` | schemas (`cleanTag`, tags cleaned and folded before they are held to V8's rules, the list's `q`, `tag` and `storyId`), errors (`invalid`, `not_found`, `story_not_found`), repository (six queries; the list's three filters are `($n IS NULL OR …)` inside one statement with the query built by `websearch_to_tsquery`, ranked by `ts_rank` when searching and by the newest edit otherwise, 201 asked for to know whether there were more than 200; the story's title joined in; three refusals translated by constraint name), service, README |
| `backend/src/app/api/notes/route.ts`, `notes/[id]/route.ts`, `notes/tags/route.ts` | `GET/POST /api/notes`, `GET/PATCH/DELETE /api/notes/:id`, `GET /api/notes/tags` |
| `backend/src/server/features/README.md` | `notes` done |

### Where a note goes, and how it is found

```mermaid
flowchart LR
  jot["Jot (header, every page)\nstoryIdFromPath"] -- "POST /api/notes" --> notes[("notes\ntitle · body · source · tags[]\nstory_id (SET NULL)")]
  form["/notebook\nJot Something Down"] -- "POST /api/notes" --> notes
  notes -- "GENERATED ALWAYS\nsetweight(to_tsvector('english', …))" --> search[("search tsvector\nGIN index")]
  page["/notebook?q=&tag=&story="] -- "GET /api/notes" --> query["websearch_to_tsquery('english', q)\ntags @> ARRAY[tag]\nstory_id = story"]
  query --> search
  query -- "ts_rank, then newest\n200 at most, more?" --> page
  page -- "card" --> one["/notebook/:id\nNotePage"]
  one -- "PATCH · DELETE /api/notes/:id" --> notes
  overview["a story's overview"] -- "/notebook?story=…" --> page
```

### 17c · The Notebook in the browser, and Jot

**Created and changed**

| Path | What |
| --- | --- |
| `frontend/src/content/site.ts`, `content/headings.test.ts` | Notebook as a live tool (features rewritten to what exists); every word in `notebook`, headings in title case and held to it |
| `frontend/src/lib/notes.ts` | the API functions (filters only in the query string, ids through `encodeURIComponent`); pure: `cleanTag` and `parseTags` (as the server keeps tags), `tagsText`, `tagsProblem`, `noteHeading` (the title, or the first line cut at a word near 80 characters), `hasWords`, the edit form's draft and diff, `storyIdFromPath`; `NOTE_ADDED`, the event Jot sends |
| `frontend/src/pages/NotebookPage.tsx`, `components/NoteCard.tsx` | `/notebook`: Jot Something Down (the note and its tags open; title, source and story folded away, open when a story is chosen by the address), the search in the address (`q`, `tag`, `story`) with tag chips as toggles and Show Every Note, the notes as cards (title in title case, or the first line as written; the rest of the excerpt; tags; the story linking to its notes; when edited), the "more than 200" line; the tags and the shelf are helpers, and the page works without them |
| `frontend/src/pages/NotePage.tsx` | `/notebook/:id`: every field, only what changed sent, the story's link, a put-away story kept as a choice, delete after `ConfirmDialog`; a missing or malformed id is not there |
| `frontend/src/components/JotButton.tsx`, `AppShell.tsx` | Jot beside Menu in the header on every page: a native `<dialog>`, the note and tags, "Tie it to the story open now" (ticked) when under `/stories/:id`, saved without leaving the page, a link to the new note, closed by its button, the backdrop or a new page |
| `frontend/src/components/StoryNotesSection.tsx`, `pages/editor/OverviewView.tsx` | Notes on This Story on the overview: a link only, so the overview asks for nothing more |
| `frontend/src/router.tsx` | `notebook` and `notebook/:id` ahead of the placeholder |
| `frontend/src/test/fake-api.ts` | `makeNote()` and the notes routes with the real ones' refusals; `failAt(path, mode)` to fail one address at a time |
| `frontend/e2e/notebook.spec.ts`, `e2e/a11y.spec.ts` | two journeys (see Verified); `/notebook` joins the colour-contrast sweep |
| `frontend/src/components/AppShell.test.tsx`, `router.test.ts`, `pages/ToolPage.test.tsx`, `test/a11y.test.tsx` | the shell's tests name the menu sheet (Jot's dialog now comes first); the routes; the placeholder example is Art Grab; both notebook pages in the jsdom sweep |
| `frontend/vite.config.ts` | `testTimeout` 15 s: a whole page checked by axe in jsdom took up to 5.1 s under the parallel run once Jot was on every page |

**Security built in with the step**

| Threat | Defence | Tested in |
| --- | --- | --- |
| SQL injection through the search box, a tag, a story id or a note's text | parameters only; the search text only ever reaches `websearch_to_tsquery`, which cannot fail on syntax; ids must be UUIDs first; `sql-hygiene.test.ts` | the schema test, the repository against Postgres (seven hostile strings stored, read back and searched for), the schemas, the services |
| Another account's notes read, changed, counted or tied to | every query names the account; the story key is composite | `notes.repository.integration.test.ts` |
| Cross-site writes, wrong types, unknown keys, oversized bodies | `guardWrite()` / `refuseStranger()`; strict zod; V8's checks | the three route tests (403, 415, 400 for broken and for 300 KB JSON) |
| A note's text, title, tags or a story's title rendered as markup | React text nodes only | `NoteCard.test.tsx` |
| A source used to send the reader somewhere | shown as text, never as a link | `NotePage.test.tsx` |
| A 500 telling a stranger about the inside | `publicMessage()` | `notes/route.test.ts` with `NODE_ENV=production` stubbed |
| A note's address used as a path trick | `encodeURIComponent` for the id, filters only in the query string | `notes.test.ts` (`../stories` stays one escaped segment; `&storyId=` inside `q` stays inside it) |

### 17d · Live

Rick wrote "apply migration V8 to Neon, then merge dev into main", and both
ran without the safety check stopping them. Neon was read first (version
7, no `notes`), Flyway took it to 8 in 0.6 s, and the table, its six
indexes, three constraints and trigger were read back, with an English
search tried in Neon itself. `dev` was then merged to `main` (`745148b`),
and Render answered `/api/notes` at `schemaVersion` 8 about a minute
later.

The website did not follow that push. For over half an hour Vercel still
served the script from before step 17 (`index-D5J1KVum.js`, Rhyme Helper
in the menu, the placeholder at `/notebook`), with no new production
deployment (the page's cache age kept rising). `main` built from a clean
copy with `npm ci` and `npm run build`, as Vercel builds it, succeeded and
gave the same script as the local build; the commit's author was the one
whose merge had deployed an hour earlier; Vercel's status page showed no
incident. The next push to `main` (the notes, `7aaef6b`) was deployed in
about 75 seconds with the new script (`index-CXfi-05v.js`), so Vercel most
likely never received or acted on the first push. The old website had
worked with the new API meanwhile (nothing it calls changed). If a deploy
ever seems missing again: check the live script's name against the local
build's, then push again or redeploy from the Vercel dashboard.

**Verified**

- Backend `npm run check` with `TEST_DATABASE_URL`: typecheck, lint with
  zero warnings, 831 tests (87 files), statements, functions and lines
  100 %, branches 99.5 %. Against the Docker Postgres 17: the schema test
  at version 8 (46), 10 notes repository tests.
- V8 applied locally with `npm run db:migrate`; a script through the local
  API: two notes made (tags cleaned and folded), found by a word and by a
  tag, counted, one changed, an empty note, a stranger's story and a
  malformed story id refused, a hostile search answered with nothing; both
  deleted, none left.
- Frontend `npm run check`: 606 tests (63 files), statements 97.8 %,
  branches 92.2 %, functions 97.7 %, lines 99.0 %.
- `npm run e2e`: 74 passed, 2 skipped by design, in one run, with the two
  notebook journeys on a phone and a desktop: two notes from the form (an
  empty one refused first), found by a word and by a tag chip, axe with
  real colour contrast, renamed on its page, deleted; Jot from the About
  page, focused on open, cleared after saving, leading to the new note.
- In the browser pane against the local servers and database: a note from
  the form and one from Jot; "dragons" finding "A dragon sleeps…"; the tag
  chips; the header on a phone with Jot and Menu side by side and no
  sideways scroll. Both test notes deleted afterwards (none left).

- Live, through the site's own address: health at `schemaVersion` 8; a
  test note made (tags cleaned), found by a word in another form
  ("dragon" for "Dragons") and by its tag, counted among the tags,
  changed, an empty note and an unknown story refused, a cross-site
  delete refused (403), then deleted: 0 notes before, 0 after. A search
  for `'; DROP TABLE notes; --` was answered 403 with an HTML page
  carrying a `Cf-Ray` header, apparently by the Cloudflare layer in front
  of Render, before it reached the API; a writer searching for text like
  that would see "out of reach".

- The live website after the second push: `/notebook` in the browser
  pane, "Nothing jotted yet", Jot in the header, the Workshop menu with
  six tools and no Rhyme Helper, no console errors. Render restarting for
  the same push held the first requests for a few seconds (the page showed
  "Turning the pages…" until it answered; health took 5.6 s once).

**Not verified**

- Why Vercel skipped `745148b`: the dashboard was not looked at.
- CI.
- Jot from inside a story in a real browser (the unit tests cover it on a
  story page; the journeys use the About page).
- A notebook with thousands of notes: the list stops at 200 and the search
  uses the index, but neither was timed.

## Step 18 · Art Grab

The last tool in the workshop. The plan (18a the database and the API, 18b
the pages, 18c notes and live) was presented with one decision for Rick:
where the picture files live. Cloudflare R2 asks for a card before it can
be switched on; Backblaze B2 needs a new account and a secret; Postgres
needs neither. Rick said "no go ahead" (no, he would not do any of it
himself; go ahead), taken as option A: pictures in Postgres, on Neon when
live. See the decision log and `../references/free-tier-limits.md`.

### 18a · Migration V9, sharp, and the API

**Created and changed**

| Path | What |
| --- | --- |
| `backend/db/migration/V9__art.sql` | `art_assets` settled before its first row: `mime_type` only PNG, JPEG, WebP or GIF (`art_assets_mime_type_check`, never SVG); width and height required, at most 20 000 each; `character_id` held to the picture's story and account (`art_assets_character_fkey`, `SET NULL (character_id)`) and only with a story (`art_assets_character_needs_story`); `page_position` for a picture-book page, set by the trigger `art_assets_place_page` (a new page at the end of its book after locking the story's row; none for anything else), held by `art_assets_page_check` and the deferred `art_assets_story_page_key`. `art_files`: the kept image (to 25 MB) and its thumbnail (to 1 MB), keyed by the picture, deleted with it (`art_files_asset_fkey`). Two V1 keys renamed: `art_assets_story_fkey`, `world_entries_art_fkey` |
| `backend/package.json` | `sharp` (Apache-2.0, libvips LGPL), already the image tool's |
| `backend/src/server/features/art/*` | `art.images.ts` (the first bytes must say PNG, JPEG, WebP or GIF and sharp must agree; the header read without a pixel limit and refused over 40 megapixels with its own message; turned upright, shrunk to 2000 px, written as WebP 85, which drops EXIF and GPS; a 400 px WebP thumbnail; SHA-256 of what is kept; sharp's cache off, one picture at a time), schemas (the upload's text fields, a change, the list's filters, the page order, `titleFromFileName`), errors, repository (the picture and its file in one statement; the world entries that show it as JSON; moving to another story lets go of the character unless one is named; three refusals translated by name), service, README |
| `backend/src/app/api/art/…`, `stories/[id]/pages/order` | `GET/POST /api/art`, `GET/PATCH/DELETE /api/art/:id`, `GET /api/art/:id/image` and `/thumbnail`, `PUT /api/stories/:id/pages/order` |
| `backend/src/server/http/guards.ts`, `write-guards.ts` | `MAX_UPLOAD_BYTES` (10 MB), `isFormRequest`, `declaredLength`, `readCapped` (counts what arrives and stops at the first byte over); `guardUpload`: 403, 415, 411, 413 by what is declared and by what arrives, then the form parsed with one file named `file` and each field once (400 otherwise) |
| `backend/src/server/http/responses.ts`, `security-headers.ts`, `proxy.ts` | `picture()`: every security header, the CSP with `sandbox` added, `Cache-Control: private, max-age=31536000, immutable`. The proxy's headers win over the route's, so for a picture read it leaves `Cache-Control` and the CSP to the route; picture reads spend from a rate-limit bucket of their own |
| `backend/src/server/features/world-entries/*` | `artAssetId` on an entry, set and cleared by a change; another account's picture refused as `art_not_found` |
| `backend/src/server/db/schema.integration.test.ts` | version 9, fourteen tables; a V9 block, with a two-connection race for two pages added to one book at once; `art_files` named as the one table without an id or timestamps of its own |

### Where a picture goes

```mermaid
flowchart LR
  form["/art · Add a Picture\nchosen or dropped\nfileProblem() first\nblob: preview"] -- "POST /api/art\nmultipart, 10 MB" --> guard["guardUpload\n403 · 415 · 411 · 413 · 400"]
  guard --> images["art.images.ts\nfirst bytes = sharp's format\n≤ 40 MP · upright · ≤ 2000 px WebP\nthumbnail 400 px · SHA-256"]
  images --> one["one INSERT … WITH"]
  one --> assets[("art_assets\nkind · title · alt\nstory · character\npage_position (trigger)")]
  one --> files[("art_files\nimage · thumbnail\nCASCADE")]
  card["gallery card, strip, book page"] -- "GET /api/art/:id/thumbnail\nown rate bucket" --> files
  full["/art/:id, an entry's picture"] -- "GET /api/art/:id/image" --> files
  files -- "private, a year, immutable\nCSP … sandbox · nosniff" --> card
  entry[("world_entries.art_asset_id\nSET NULL")] --> assets
```

### 18b · Art Grab in the browser

**Created and changed**

| Path | What |
| --- | --- |
| `frontend/src/lib/api.ts` | `api(path, { form })`: a `FormData` body, its type and boundary left to the browser; 411 and 413 read as `invalid` |
| `frontend/src/lib/art.ts` | the API functions (an upload leaves empty fields out, and a character without a story); `pictureSrc`; pure: `fileProblem`, `formatBytes`, `titleFromFileName`, `fitInside`, `altOf`, `stripOrder`, the edit form's draft and diff (the character goes with the story) |
| `frontend/src/content/site.ts` | Art Grab live, its features rewritten to what exists; `artKinds`; every word in `art`; Worldbuilding's map line |
| `frontend/src/pages/ArtPage.tsx` | `/art`: Add a Picture (file field and drop zone, preview, title, description, kind, story, the story's cast), kind chips and "Show pictures for" in the address, the gallery, The Picture Book when a story is chosen; `?story=` and `?character=` fill in the form |
| `frontend/src/pages/PicturePage.tsx` | `/art/:id`: the picture whole with its size and file size, the fields (only what changed sent; a put-away story kept as a choice), Where It Appears (story, character, world entries), delete after asking |
| `frontend/src/components/PictureCard.tsx`, `PicturesStrip.tsx`, `PictureBook.tsx`, `EntryPictureSection.tsx` | a gallery card (thumbnail lazy, its space kept, the description as its alt or none beside its title); Pictures for This Story and a character's Pictures (eight at most, covers first, the name the strip is about left off); the book's pages with arrows (shown at once, put back if refused); a world entry's picture, maps first in the choice |
| `frontend/src/pages/editor/OverviewView.tsx`, `CharacterPage.tsx`, `EntryPage.tsx`, `router.tsx` | the strips and the entry's picture wired in; `art` and `art/:id` ahead of the placeholder |
| `frontend/vercel.json`, `src/test/security.test.ts` | `img-src 'self' data: blob:` for the preview |
| `frontend/src/test/fake-api.ts` | `makePicture()`, the art routes (an upload read from the form), the page order, an entry's picture |
| `frontend/src/pages/ToolPage.test.tsx` | no tool is unbuilt now: the placeholder is tested with a made-up Sketchbook mocked into the content |
| `frontend/e2e/art.spec.ts`, `helpers.ts` and five older specs | two journeys; `answerArt()` for the journeys that open pages which now ask for pictures |

**Security built in with the step**

| Threat | Defence | Tested in |
| --- | --- | --- |
| A script dressed as a picture (SVG, HTML named `.png`, a GIF header before a script, a PNG signature before a JPEG) | the first bytes and sharp must agree on PNG, JPEG, WebP or GIF; the bytes kept are sharp's WebP, never what was sent; V9 refuses any other type; served with `nosniff`, `Content-Disposition: inline` and a CSP of `default-src 'none'` plus `sandbox` | `art.images.test.ts`, the schema test, the image route test |
| A decompression bomb or a huge file | 40 megapixels judged from the header before decoding, sharp's own limit on the decode; 10 MB by Content-Length and by the bytes that arrive, the read stopped at the first byte over | `art.images.test.ts` (a header claiming 100 000 × 100 000), `guards.test.ts` (an endless stream), `write-guards.test.ts` (a body lying about its length) |
| Where and when a photo was taken, leaked | re-encoding drops EXIF and GPS | `art.images.test.ts` (a JPEG with GPS in, none out); the scripted run |
| A form that is not one: no length, two files, a field twice, an unknown field, a `__proto__` field | `guardUpload` and the strict schema | `write-guards.test.ts`, `art.schemas.test.ts` |
| A picture kept by Vercel's CDN, which caches what it proxies (projects made after April 2026) | `Cache-Control: private` on the bytes; `no-store` on every JSON answer and every error | the route tests; a production build's headers |
| Thumbnails using up the rate limit | picture reads spend from their own bucket | `proxy.test.ts` |
| Another account's picture, story or character read, served, linked or reordered | every query names the account; the story, character, file and entry keys are composite | the repository and world-entries tests against Postgres |
| SQL injection in a title, a description, a filter or a file name | parameters only; ids UUIDs first; `sql-hygiene.test.ts` | seven hostile strings stored and read back |
| A cross-site upload, change or delete | `guardUpload`, `guardWrite`, `refuseStranger` | the route tests and the scripted run (403) |

**Verified**

- Backend `npm run check` with `TEST_DATABASE_URL`: 945 tests (96 files);
  statements 99.9 %, branches 99.4 %, functions and lines 100 %. Against
  the Docker Postgres 17: the schema test at version 9 with the V9 block
  and its race, 11 art repository tests, the world entries' picture.
- V9 applied locally (`docker compose run --rm flyway migrate`). A script
  through the local API, on `next dev` and again on a production build
  (`next build`, `next start` on 8458): a 3000 × 1500 JPEG with GPS kept as
  a 2000 × 1000 WebP with no EXIF and a 400 × 200 thumbnail; the picture's
  `Cache-Control` and CSP as the route sets them (the first run showed the
  proxy overwriting them, which is how that was found); three pages
  numbered 1 to 3 and reordered; a missing page refused; SVG, HTML named
  `.png`, a truncated JPEG, an unknown field, a stranger's story, 11 MB, a
  cross-site delete and a JSON post all refused; nothing left after.
- Frontend `npm run check`: 674 tests (68 files), statements 97.9 %,
  branches 92.3 %, functions 97.6 %, lines 99.0 %; three full runs in a row
  without a failure once the page tests waited for the new requests.
- `npm run e2e`: 78 passed, 2 skipped by design: on a phone and a desktop,
  a picture chosen (a text file refused first), previewed, added, its
  thumbnail drawn, axe with real colour contrast, opened, renamed, deleted;
  a story's picture book reordered.
- In the browser pane against the local servers, with sharp's real output:
  the gallery (six pictures, square frames, a 1600 × 2400 cover kept at
  1333 × 2000), a page moved in the book, a picture's page, the strip on a
  story's overview and on a character's profile, a world entry's map; no
  console errors. The test story, character, world and pictures deleted
  after (no pictures or files left).

**Not verified**

- CI passed on the step's pushes (Rick, 2026-10-05). Live since 23c (V9 on
  Neon); the live checks below are still to do.
- Whether Vercel's rewrite takes a 10 MB upload: its limits page names a
  120-second proxy timeout and no body limit for external rewrites. To be
  tried live. (Tried 2026-10-06, step 26f: a 5 to 10 MB photo went
  through.)
- sharp's speed and memory on Render's free instance (0.1 CPU, 512 MB): a
  large upload may take several seconds there.
- Firefox, Safari, a real phone; dragging a file in a real browser (only
  the drop event in jsdom).
- An animated GIF keeps only its first frame (by design; not tried in a
  browser).

## Step 23 · Sign-in, for the owner and a few family members

Rick asked for sign-in so that "a few family members can work on their own
stuff". The plan parked on 2026-10-04 was brought up to date and changed in
one place: registration is by invite from the owner, not open and not
closed. Rick said "go ahead". Art Grab's going live (V9) was set aside for
a later session at his word, so V9 and V10 both waited for Neon (23c
put them there).

**How it works:** the first person to register claims the seeded writer
(and the work already in it) and becomes the owner. The owner makes invite
links on the Family page and sends them by hand; each works once, for a
week. A forgotten password is a reset link from the owner. Nobody sees
anyone else's work: every table has carried `account_id` since V1, so this
step only decides whose request it is.

### 23a · Migration V10, the auth and family features, every route

**Created and changed**

| Path | What |
| --- | --- |
| `backend/db/migration/V10__sign_in.sql` | `accounts.email` (trimmed, lowercased, shaped like one, `accounts_email_key`), `password_hash` (scrypt in BookLife's shape), both or neither, `is_owner` (one at most, `accounts_one_owner_idx`; only with an email), `last_signed_in_at`. `sessions`: a token's SHA-256 only, unique, thirty days. `invites`: join, or reset for one account (`invites_for_check`), a note, a code's SHA-256 only, a week, used once |
| `backend/src/server/features/auth/*` | `auth.secrets.ts` (random 32-byte tokens, SHA-256, Node's scrypt at N 2^15 r 8 p 1, costs bounded when checking, a dummy hash for unknown emails), schemas (passwords 10 to 200), repository (the claim, joining and a reset each one statement), service (register, sign in and out, reset, a link's purpose, whose session) |
| `backend/src/server/features/family/*` | the owner check; members, waiting links, a new join or reset link (its code answered once), cancelling, `pg_database_size` against Neon's 0.5 GB |
| `backend/src/server/auth/current-account.ts`, `local-account.ts`, `session-rules.ts` | `authenticate(request)`: the account the session cookie belongs to, or 401 (and the stale cookie cleared) before anything is read; the seeded writer's id; how long sessions and links last |
| `backend/src/server/http/session-cookie.ts`, `feature-errors.ts` | the cookie (`HttpOnly`, `SameSite=Lax`, `Path=/api`, thirty days, `Secure` in production); 401 for `unauthenticated`, 403 for `forbidden` |
| `backend/src/app/api/auth/*`, `family/*` | `GET /api/auth/session`; `POST /api/auth/register`, `login`, `logout`, `reset`, `invite`; `GET /api/family`, `POST /api/family/invites`, `DELETE /api/family/invites/:id` |
| every other `backend/src/app/api/**/route.ts` (29 files, 57 handlers) | `authenticate()` first, then the guards, then the service with `signedIn.accountId` |
| `backend/src/proxy.ts` | three limits: sign-in attempts ten a minute per address; each signed-in person their own allowance; a household (one address) five people's worth |
| `backend/src/test/setup.ts`, `app/api/signed-out.test.ts` | route tests signed in as the seeded writer by default; a sweep that finds every route file and calls every method with no session and with forged ones: 401, no body read, at most the one session lookup |

### Whose request it is

```mermaid
flowchart LR
  browser["browser\ncookie booklife_session (HttpOnly, Lax, /api)"] -- "/api/…" --> proxy["proxy.ts\nsign-in: 10/min per address\nperson: own bucket · household: ×5"]
  proxy --> route["route.ts\nauthenticate(request)"]
  route -- "SHA-256(token)" --> sessions[("sessions\ntoken_hash · expires_at")]
  sessions -- "account_id" --> route
  route -- "401 before any body is read" --> browser
  route -- "signedIn.accountId" --> service["service → repository\n(unchanged since V1: account first)"]
  owner["owner on /family"] -- "POST /api/family/invites" --> invites[("invites\ncode_hash · purpose · 7 days")]
  invites -. "link sent by hand: /join#code" .-> join["/join → POST /api/auth/register {code}"]
  join -- "one statement: spend invite + make account" --> accounts[("accounts\nemail · scrypt hash · is_owner")]
```

### 23b · The website

**Created and changed**

| Path | What |
| --- | --- |
| `frontend/src/lib/auth.ts` | the sign-in and family calls; pure: `inviteLink` (the code after a '#'), `codeFromHash`, `passwordProblem`, `nextPath` (only this site's own pages, never a sign-in page), `megabytes` |
| `frontend/src/lib/api.ts`, `lib/account.ts` | 401 is `signed_out`, and any 401 outside `/api/auth/` sends `booklife:signed-out`; the account has `email` and `isOwner` |
| `frontend/src/components/AccountProvider.tsx`, `account-context.ts`, `RequireSignIn.tsx` | the session (`loading`, `signed-in`, `signed-out`, `unreachable`) from `GET /api/auth/session`; the time zone per account; the guard around every page with a person's work (it waits for nothing: the page's own requests find out) |
| `frontend/src/pages/SignInPage.tsx`, `JoinPage.tsx`, `ResetPage.tsx`, `FamilyPage.tsx`, `AuthPage.module.css`, `FamilyPage.module.css` | Sign In (or Make This Workshop Yours), Join, Choose a New Password, a spent link's page, and the owner's Family page (members with a reset link each, Invite Someone, The Link to Send with Copy, Links Waiting with Cancel, Room Left as a `<meter>`) |
| `frontend/src/components/AppShell.tsx` | Sign in in Jot's place when signed out; Sign out and, for the owner, Family in the header and the menu sheet; signing out goes home first with `flushSync`, then forgets the account |
| `frontend/src/router.tsx` | `sign-in`, `join`, `reset` open; every tool's pages and `family` inside `RequireSignIn` |
| `frontend/src/content/site.ts`, `content/headings.test.ts` | every word in `auth`; the headings test now also holds every key ending in `Heading` |
| `frontend/src/test/fake-api.ts` | a session flag (signed in by default), 401 for all but sign-in's routes without one, the auth and family routes |
| `frontend/e2e/auth.spec.ts`, `helpers.ts` | five journeys; `answerAccount` answers the session too, signed in |

**Security built in with the step**

| Threat | Defence | Tested in |
| --- | --- | --- |
| One person reading, changing or deleting another's work | every route takes the account from the session; every query already names it | the HTTP walkthrough (404 both ways), the repositories against Postgres |
| A request with no session, a forged one, an expired one | `authenticate()` first, 401, nothing read; a stale cookie cleared | `signed-out.test.ts` (every route, every method), `current-account.test.ts` |
| A stolen database copy signing anyone in | only SHA-256s of tokens and codes; scrypt for passwords | the schema test (hash shapes), `auth.secrets.test.ts` |
| Guessing passwords or invite codes | ten attempts a minute per address; 256-bit tokens; codes used once, for a week | `proxy.test.ts`; the walkthrough (429 after ten) |
| Telling a wrong email from a wrong password | the same words and a dummy hash for unknown emails | `auth.service.test.ts`, the walkthrough |
| A stranger registering | without a code, only the very first registration (the claim); a second is refused | the schema test (one owner), the repository against Postgres, the walkthrough |
| Another site signing someone in or out, or writing with their cookie | `SameSite=Lax`; the origin guards on every write and on logout | the route tests (403), the walkthrough (cross-site write 403) |
| A script reading the session | `HttpOnly`; the token never in a response body | `session-cookie.test.ts`, `auth-routes.test.ts` |
| An invite code in a server's logs | the code rides after '#' and is only ever in a POST body | `auth.test.ts`, the join journey (no request address holds it) |
| A family member making links | every family method checks the owner first (403) | `family.service.test.ts`, the walkthrough |
| A huge password costing the server | 200 characters at most; scrypt costs bounded when checking a stored hash | `auth.schemas.test.ts`, `auth.secrets.test.ts` |
| Sending the writer elsewhere after signing in | `nextPath()` takes only this site's own paths | `auth.test.ts`, `SignInPage.test.tsx` |

**Verified**

- Backend `npm run check` with `TEST_DATABASE_URL`: 1077 tests (107
  files); statements 99.95 %, branches 99.4 %, functions and lines 100 %.
  The V10 schema block and 10 auth and family repository tests against
  the Docker Postgres 17 (each setting any local owner aside inside its
  rolled-back transaction).
- A walkthrough over HTTP on a production build against a throwaway
  database (made, migrated, dropped after): signed out 401; the claim
  (201, cookie `Secure; HttpOnly; SameSite=lax; Path=/api`, 30 days, the
  token not in the body); a second claim refused; an invite made, looked
  up, used to join, refused when used again; Rick and Mum each 404 on the
  other's story (read, rename, delete); Mum 403 on the Family page and on
  making links; the same words for a wrong password and an unknown email;
  a reset link ending Mum's old session, the old password refused, the
  new one working; sign out then 401; a cross-site write with a session
  403; password guesses 429. The first try reached a stale `next start`
  from step 18 still on the port, on the local database; it made two
  reads and its one write (a register) found no route, so nothing changed.
- Frontend `npm run check`: 740 tests (74 files), statements 98.1 %,
  branches 92.7 %, functions 97.7 %, lines 99.1 %.
- `npm run e2e`: 88 passed, 2 skipped by design, the five new journeys
  five times in a row once signing out was fixed (it had sent the writer
  to Sign In from a guarded page, on the phone two runs in three: the
  move home ran in a React transition, after the guard saw "signed out").

**Not verified**

- The website against the real backend in a browser: the pane check was
  set up (a production backend and a site forwarding to it, on a second
  throwaway database) and stopped at Rick's word to save the session;
  the cookie through Vite's proxy and the Family page with real data were
  seen only through tests and the HTTP walkthrough.
- Live, beyond the claim (23c): the cookie through Vercel's rewrite to
  Render, a 10 MB upload, picture headers, the preview under the real CSP.
  (All seen 2026-10-06, step 26f.)
- Rick claimed his local workshop himself (2026-10-05).
- Firefox and Safari (the `Secure` cookie on http://localhost only matters
  in development, where it is not set).

### 23c · Live

Rick merged `dev` into `main` through PR #10 (`6e34c22`) before V9 and V10
were on Neon. At 23:26 UTC Render still ran the old code
(`/api/auth/session` 404, health at `schemaVersion` 8). On Rick's words
("apply migrations V9 and V10 to Neon") the Neon runner was rebuilt in the
session scratchpad and Flyway applied both in 1.4 s. Two minutes later
health said 10 and `/api/auth/session` answered
`{"account":null,"ownerExists":false}`: Render had redeployed in between,
so the new code may have met V8 for up to about two minutes. Rick then
claimed the live workshop, and his local one.

| Place | What |
| --- | --- |
| Neon `booklife` | V9 `art` and V10 `sign in` applied 2026-10-05 at 23:28 UTC; `flyway info` before: 1 to 8 Success, 9 and 10 Pending |
| Session scratchpad `neon.cjs` | rebuilt: reads `NEON_DIRECT_URL` from `backend/.env.neon.local` and hands the `jdbc:` URL, user and password to the `flyway/flyway:11` container as environment variables, never on a command line; `info`, `migrate`, `validate` |
| `main` | PR #10 (Rick), which deployed the website (Vercel serves `index-yWxbUFJ6.js`, the same name as a local build) and the API (Render) |

**Verified:** Flyway's own output; live health at `schemaVersion` 10; the
live page's script name equal to the local build's; `ownerExists` false
before Rick's claim and true after, live and local.

**Not verified:** anything that needs someone signed in on the live site
(the cookie's attributes through Vercel's rewrite, a 10 MB upload, the
picture headers, the preview under the real CSP; all seen 2026-10-06,
step 26f); what the live site answered in the two minutes between Render's
deploy and the migration.

## Step 24 · An eye on the password, and a lighter haze on the home page

Two requests from Rick once sign-in was live: "add a show password icon to
the register and sign in password inputs", and, while that was being
built, the big round haze in the middle of the home page moved "to the
left a little", "a little thinner and less circular". The plan was
presented and Rick said "go ahead but show me where in the code making
changes to the fog so i can play with it later". The plan named the SVG fog
bank in `ForestBackdrop.tsx`; measuring in the browser pane showed that
the round shape is the hero's text haze (`.mist::before`, 776 × 675 px,
centred on the page), so that is what changed, and the fog bank is as it
was. Rick then steered it while watching: "move it left a little so a
writers workshop is more visible", "a little more", "and a little
lighter".

### 24a · Show password

| Path | What |
| --- | --- |
| `frontend/src/components/PasswordInput.tsx`, `.module.css` | the password box with an eye button inside its right edge: `type="button"`, one fixed name, "Show password", with `aria-pressed` and `aria-controls`; a native `submit` listener on the box's form hides the password again (in `flushSync`), so the browser still finds a password field to save; spell-check, autocorrect and autocapitalise off, so a shown password never goes to a spelling service; Edge's own `::-ms-reveal` eye hidden; the focus ring drawn inward |
| `frontend/src/content/icons.ts` | `eye`, `eyeOff` |
| `frontend/src/content/site.ts` | `auth.fields.showPassword` |
| `frontend/src/pages/SignInPage.tsx` | the sign-in password and `NewPasswordField` (Make This Workshop Yours, Join, Reset) use it |
| tests | `PasswordInput.test.tsx`, 8 tests: hidden at first; on and off, keeping the value; never submits; hidden again on submit; its listener removed on unmount; outside a form; spelling off; axe hidden and shown. `SignInPage.test.tsx`: the eye on both forms. `e2e/auth.spec.ts`: the eye clicked, the type and `aria-pressed` checked, hidden again after a submit; the `Password` locator is now `exact`, since Playwright matches labels by substring and "Show password" would match too |

### 24b · The haze behind the headline

| Path | What |
| --- | --- |
| `frontend/src/pages/HomePage.module.css` | `:global(.mist).hero::before` gives the hero its own haze shape (colours and blur stay with `.mist::before` in `styles/global.css`): `inset: -1rem 6rem 2rem -14rem` (further left, a little higher, wider than tall), an uneven `border-radius`, `opacity: 0.7` (0.6 since 24c). On a phone the inset is `-1rem -1rem 0 -4rem`, so the right edge still reaches where a phone's lines end. A comment named the three settings to play with; Rick took it out in 24c, so they are listed here: `inset` (top, right, bottom, left; negative reaches out), `border-radius` (the outline), `opacity` (1 is as thick as the other hazes) |

**Verified**

- Frontend `npm run check`: 749 tests (75 files), statements 98.0 %,
  branches 92.7 %, functions 97.7 %, lines 99.1 %. One of three runs had
  one failing test that passed on the next run; which one was not kept.
- `npm run e2e`, the whole suite at once: 85 passed, 2 skipped by
  design, 3 over the 30 s budget, all axe checks on the phone (`/`,
  `/about`, the set-up journey). Run alone, the phone's accessibility and
  sign-in journeys passed, 13 of 13, the slowest in 25.8 s. `/about` was
  not changed, so this is load, not the haze, but it is close to the
  budget.
- In the browser pane on the local servers: the eye on Sign In (dots,
  then the words and the crossed-out eye; nothing submitted); the home
  page at 1440 × 900 before and after each of the four adjustments, and at
  375 × 812 (no sideways scroll, the text readable).
- The backend's half of `npm run check` was not run: nothing in
  `backend/` changed.

**Not verified**

- Password managers saving after the eye was used (Chrome, Edge,
  Firefox): hiding on submit is tested in jsdom and in Chromium's `type`
  attribute only.
- Neither part is live until `dev` is merged into `main`.
- Seen in passing: on a 375 px phone the header's "Sign in" button wraps
  onto two lines (from step 23; untouched here).

### 24c · Rick's own tuning

Rick then edited the files himself in his editor, watching the page, and
asked for one more change ("lighten the fog behind the workshop") and a
commit. One of his saves first came back with the hero haze at an earlier
round's values; asked, he chose to restore the settled ones, and the later
saves kept them.

| Path | What |
| --- | --- |
| `frontend/src/components/ForestBackdrop.tsx` | Rick: the drifting mist band `bl-mistfill` at 0.2 / 0.3 / 0.1 (was 0 / 0.4 / 0), so it is thinner in the middle and no longer fades to nothing at its edges; the fog bank `bl-fogbank` at 0.6 / 0.55 / 0 (was 0.85 / 0.5 / 0) |
| `frontend/src/pages/HomePage.module.css` | Rick: the hero haze at `opacity: 0.6`, its comment taken out; the paragraph under the headline (`.lede`) moved left by 7rem from 760 px up. Claude: the haze behind "The Workshop" at `opacity: 0.6` (`:global(#tools) .sectionHead::before`, that section only), and the paragraph's move capped with `max(-7rem, (44rem - 100vw) / 2 + var(--gutter))`, the room left of the block less the gutter |

The cap was needed: with a plain `-7rem`, at 800 px wide the paragraph
started at -56 px, its first letters off the page (the `-3rem` first
suggested had the same flaw just above 760 px).

**Verified**

- In the browser pane, the paragraph's left edge: 18 px at 800 wide, 41 px
  at 1024, 249 px at 1440 (Rick's full 7rem, 112 px left of the headline),
  unmoved on a phone; no sideways scroll at any of them. The haze behind
  "The Workshop" at 0.6, "From Seed to Book" still at 1.
- Frontend `npm run check`: 749 tests, coverage 98.0 / 92.6 / 97.7 /
  99.1. `e2e/a11y.spec.ts` and `e2e/journeys.spec.ts`: 34 passed, 2
  skipped by design, axe with real colour contrast on every page, desktop
  and phone, with the lighter hazes.

**Not verified**

- How the lighter hazes read over the photo on a real phone and in
  daylight (axe passed, but its contrast check over a photo is partly
  "incomplete").
- Live: not until `dev` is merged into `main`.

### 24d · Every haze at the home page's opacity

Rick: "make all the apps fog and mist match the homepages opacity". The
forest's SVG fog and mist is one drawing in `ForestBackdrop`, already the
same on every page, so the difference was the white haze behind text.

| Path | What |
| --- | --- |
| `frontend/src/styles/global.css` | `.mist::before` at `opacity: 0.6`, every page, with a comment saying 1 is full |
| `frontend/src/pages/HomePage.module.css` | the hero's and "The Workshop"'s own `opacity: 0.6` taken out, so the one number sets every haze; the hero keeps its shape |

**Verified:** every `.mist` measured 0.6 on `/` and `/about` in the pane;
frontend tests 749 (one `StoryPage` test, "opens the story in the editor",
timed out waiting for the relationship map's text under the full run and
passed 5 of 5 alone: a flake, not this change); `npm run e2e` with 4
workers, 88 passed, 2 skipped by design, axe with real colour contrast on
every page, desktop and phone.

**Not verified:** a real phone in daylight with the lighter hazes.

## Step 25 · Tesni, the cat on the Workshop cards

Rick asked for "a little siamese cat at the bottom that chaces and jumps at
random pixies", then shaped her live over the evening, a message at a time:
on the home page, About and Family only; twice as high a jump, at pixies
and light orbs only, not at random; on top of the Workshop cards and on the
home page only; quicker, re-aiming before the jump; catching a pixie,
pulling it down and letting go; pixies only, once one is low enough; a
"Tesni" button beside Jot, off on every load; "Call Tesni" and (after
"Closet") "Spray Tesni", no picture; signed in only; running on and off
rather than appearing; a better drawing; a longer, straighter, less
tapered, then squiggly tail ("perfect"). The first build put her behind
the page in the forest backdrop; she was hidden by the cards there, which
is what led to the cards.

### What she does

```mermaid
stateDiagram-v2
  [*] --> Away
  Away --> Enter: Call Tesni
  Enter --> Watch: on the cards
  Watch --> Watch: no pixie low enough (look again in 0.5 s)
  Watch --> Run: a pixie in reach
  Run --> Run: it drifted (at most 3 runs)
  Run --> Crouch: in place
  Run --> Rest: it got away
  Crouch --> Leap: aim where it will be at the top
  Leap --> Pin: caught at the top of the jump
  Pin --> Rest: let go, it floats home
  Rest --> Watch
  Watch --> Exit: Spray Tesni
  Rest --> Exit: Spray Tesni
  Exit --> Away: off the left edge
```

She looks again where her pixie is after every move (the pixies wander
on CSS paths in the fixed backdrop; she is in the page, so both are read
with `getBoundingClientRect` and compared in her layer's pixels). Before the
pounce she measures how fast it drifted during the crouch and leads it. A
spray mid-move lets the move finish (a pinned pixie is let go first).

| Path | What |
| --- | --- |
| `frontend/src/lib/cat.ts` | the pure logic: `CAT` (her numbers: a 0.55 px/ms dash, a 350 ms crouch, pounces 40 to 340 px, paws 32 ahead and 26 up at the top, a 1.3 s pin, a 1.8 s float home), `spotsIn` (the pixies only), `inReach`, `pickTarget` (never the one just caught while there is another), `driftOf`, `planEnter`/`planExit`/`planWatch`/`planRest`/`planApproach`/`planCrouch`/`planLeap` (leads the pixie, catches it)/`planPin`/`planLanding`, `nextMove`, `frameAt` (an eased run, a parabola for the leap), `pawsAt`, `holding`, `releaseLeft`, `catTransform` |
| `frontend/src/components/ForestCat.tsx`, `.module.css` | Tesni: one `requestAnimationFrame` loop (frames capped at 50 ms, so a background tab resumes rather than jumps), only running while she is out; moved by SVG `transform`, `data-pose` and `visibility` attributes, never a style (the CSP has no `'unsafe-inline'` for styles); a caught pixie and its clearing in the mist moved by the `transform` of the forest's `[data-hold]` groups, put back if she leaves the page mid-catch; four poses (sit, run with two leg frames, crouch, leap) drawn in an 80 by 60 box with a coat gradient, a radial seal-point mask, gradient legs, almond blue eyes with a glint, whiskers and a squiggly round-tipped tail; reduced motion: she just sits there while called |
| `frontend/src/components/tesni-context.ts`, `TesniButton.tsx`, `.module.css` | whether she is out, and the switch: "Call Tesni" or "Spray Tesni", filled blue while she is out, no pressed state (the words say what a press does) |
| `frontend/src/components/AppShell.tsx`, `.module.css` | the state (away on every load; `out` is `signedIn && called`, so signing out sends her off); her switch for someone signed in on the home page: in the header beside Jot from 860 px, else first in the menu sheet, which closes on the press |
| `frontend/src/components/ForestBackdrop.tsx` | each pixie and its clearing in a `data-hold` group |
| `frontend/src/pages/HomePage.tsx`, `.module.css` | her layer just above the cards (`.cards`, positioned, 2rem of room above so a sitting cat fits under the words) |
| `frontend/src/content/site.ts` | `tesni.call`, `tesni.spray` |
| tests | `lib/cat.test.ts` (46), `ForestCat.test.tsx` (14: away until called, in from past the edge, the whole catch with the pixie pulled down and let go, sprayed while sitting and mid-chase, called back while leaving, resize, unmount puts the pixie back, a long pause, reduced motion, no animation frames, a pixie that cannot be measured), `TesniButton.test.tsx` (5, axe), `AppShell.test.tsx` (home only, signed in only, header and sheet), `HomePage.test.tsx` (the layer above the cards, away), `e2e/cat.spec.ts` (8: called, feet on the cards, sprayed off with every pixie home, the switch beside Jot or in the sheet, signed in and home only, reduced motion) |

**Verified**

- Watched in a headless Chromium against the dev server with a stand-in
  session (nothing touched a database): she ran in from x -192, caught the
  blue and gold pixies (paws within 10 to 25 px of them at the top of
  each pounce before catching was added; the pixie pulled to her paws
  after), pinned and let them go, and ran off in 1.8 s with every pixie
  home; no sideways scroll at 1360 or 375 wide. Rick watched the
  changes live in his own browser and steered them.
- Frontend `npm run check`: 817 tests (78 files), statements 97.9 %,
  branches 92.9 %, functions 97.7 %, lines 99.1 %. Tesni's 8 journeys passed
  twice in a row on their own.
- `npm run e2e` with 4 workers: 96 passed, 2 skipped by design, every
  page with axe and real colour contrast, desktop and phone (finished just
  after the push).

**Not verified**

- Firefox and Safari (SVG `transform-box` for the tail flick, gradient
  strokes on the legs).
- A real phone: whether a pixie ever drifts low enough over the cards
  there (the forest is cropped on a phone).
- Watching her on the live site. She went live with Rick's PR #12
  (2026-10-05 23:18 CDT); the live script's name matched the local build's
  the next day, but nobody has called her there yet.

## Step 26 · Loose ends after sign-in

Four small things left open by steps 23 to 25, on Rick's "go ahead"
(2026-10-06), and a backend test found failing on the way. No migration,
no change to the backend's code.

### 26a · Sign in on one line on a phone

Signed out, a phone's header holds the brand, Sign in and Menu in one flex
row. At 375 px the row squeezed Sign in until its two words wrapped: a
70 px pill beside a 44 px one. `white-space: nowrap` on `.signIn` (and on
`.menuButton`, one word today) keeps each on one line. Measured in the
pane, the row then fits down to 320 px with no sideways scroll; the brand
gives up a few pixels. A phone journey in `e2e/auth.spec.ts` checks both
controls at 412, 375 and 320 px. Run against a build without the fix, it
failed with "Sign in at 375 px" at 69.6 px.

### 26b · Room for the phone's accessibility checks

`test.slow()` (three times the 30 s budget) on the page-by-page axe checks
in `e2e/a11y.spec.ts` and on the set-up journey in `e2e/auth.spec.ts`. Alone
they took 25.8 s at most, but in step 24 a full run under load pushed three
of them past 30 s. Every other phone journey with axe already had it.

### 26c · Live, without signing in

Read-only requests to https://booklife-webapp.vercel.app on 2026-10-06:

| Request | Answer |
| --- | --- |
| `/` | 200 with the headers `vercel.json` sets: CSP, HSTS (two years, subdomains), `nosniff`, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy, COOP |
| `/api/health` | 200, `schemaVersion` 10, `Cache-Control: no-store`, the same headers plus the backend's `Cross-Origin-Resource-Policy: same-site` |
| `/api/stories`, signed out | 401, `{"error":"Sign in to use the workshop."}`, `no-store`, the same headers |
| `/api/auth/session` | 200, `{"account":null,"ownerExists":true}`, no cookie set |

Art Grab's preview is `URL.createObjectURL(file)` in `ArtPage.tsx`, a
`blob:` address, and the live policy's `img-src 'self' data: blob:` allows
it. Saved pictures come through the site's own `/api` rewrite, so `'self'`
covers them. That is read from the policy, not seen in a live upload.

Seen and left alone: the hashed scripts under `/assets/` are served with
Vercel's default `Cache-Control: public, max-age=0, must-revalidate`, so a
returning browser asks about each one again on every visit. A `vercel.json`
rule giving `/assets/(.*)` a year and `immutable` would save those round
trips. That is a speed change, not a fix, and it is Rick's call.

### 26d · Notes, and a check retired

The browser check against a throwaway database, open since step 23, is
retired rather than run. It was meant to show sign-in working in a real
browser against the real backend. Since then three people have done
exactly that on the live site: Natahlia set up the workshop, and Sabrina
and Rick joined by her invites and signed in (decision log). The checklist's
status line now says everything is live, and step 25's "not live" line is
corrected.

### 26e · A schema test that assumed nobody had signed in

The backend's half of `npm run check` failed on Rick's database: "seeded
the one local account" expected the name "Local writer", and claiming the
workshop (step 23) had renamed it "Rick". CI starts from an empty database,
so it never saw this. The test now accepts either state: if the seeded
account has no email, its name is still "Local writer"; once it has one,
it has a name and an email. Steps 24 and 25 ran only the frontend's half
of the check, since nothing in `backend/` changed, so this went unnoticed
for a day.

### 26f · Live, signed in

The checks open since step 18 and 23c, which need someone signed in. Rick
ran them in Chrome on https://booklife-webapp.vercel.app on 2026-10-06,
from a checklist of exact values, and reported that every one matched:

| Check | What was expected, and matched |
| --- | --- |
| The session cookie (Application → Cookies) | `booklife_session` on `booklife-webapp.vercel.app`, not Render's address; `Path=/api`; about 30 days; `HttpOnly`; `Secure`; `SameSite=Lax` |
| A large photo in Art Grab | one of 5 to 10 MB (the checklist's range; its exact size was not noted); its `blob:` preview showed before saving, under the live CSP; the upload answered 201 through Vercel's rewrite; no CSP refusals in the console |
| The saved picture's own response | `Cache-Control: private, max-age=31536000, immutable`, `Content-Type: image/webp`, the CSP ending in `; sandbox`, `nosniff` |

So the cookie rides through the rewrite as the site's own, and a photo
over Vercel Functions' 4.5 MB limit (which BookLife does not use) goes
through: an external rewrite has no body limit of its own, as Vercel's
limits page said. The checklist ended with deleting the test picture.

**Verified**

- The 26a journey: failed on a build without the fix (69.6 px at 375),
  passed with it; skipped on the desktop by design.
- The pane at 375 × 812 against Rick's dev server: Sign in on one line.
- Live headers as in the table above (curl, 2026-10-06).
- Every browser journey: 97 passed, 3 skipped by design, 2.5 minutes.
  Frontend check: 817 tests. Backend check with the Docker Postgres: 1077
  tests, after the 26e fix.
- Signed in on the live site (26f, Rick's report): the cookie, a 5 to
  10 MB upload with its preview, the picture's headers.

**Not verified**

- An upload of exactly 10 MB live, and how long sharp took on Render's
  free instance (not timed).
- Firefox and Safari for the header and the cookie (no reason to expect a
  difference).

## Step 27 · Download the Manuscript

With the go-live list closed, Rick said "continue on", then "go on without
me", so the step was chosen in the session. A writer's whole book lived only
in the hosted database, with no way to take it out as one file: to keep a
copy, to send it to someone, or to open it in a word processor. Now the
Manuscript view ends with a **Download the Manuscript** card once there is a
chapter: **Plain text (.txt)** or **Markdown (.md)**. No migration.

### How a download flows

```mermaid
sequenceDiagram
  participant W as The writer
  participant P as ManuscriptDownload (the page)
  participant R as GET /api/stories/:id/manuscript/prose
  participant S as chaptersService().prose
  participant DB as Postgres
  W->>P: Plain text (.txt) or Markdown (.md)
  P->>R: GET, with the session cookie
  R->>S: the account, the story id
  S->>DB: the chapters, then the scenes with their prose (two parameterised queries)
  DB-->>S: rows of this account only
  S-->>R: chapters in order, each with its scenes' prose (404 for a story not theirs)
  R-->>P: { chapters }, no-store
  P->>P: manuscriptFile() and manuscriptFileName(), pure
  P-->>W: saveFile(): a Blob, a hidden link clicked, the browser saves it
```

The file is made on the page; the only request is the read, and nothing is
written. The prose comes fresh at every click, so the file holds the book
as saved at that moment.

| Path | What |
| --- | --- |
| `backend/src/server/features/chapters/chapters.repository.ts` | `prose()`: two static queries (chapters by position, scenes by position with `body`), both naming the story and the account; `assembleProse()` hangs each scene under its chapter, pure |
| `backend/src/server/features/chapters/chapters.service.ts` | `prose()`: a malformed id or an empty read of a story that is not the account's is `not_found`, as for the tree |
| `backend/src/app/api/stories/[id]/manuscript/prose/route.ts` | `GET`, signed in only (the signed-out sweep finds it by itself), `no-store` and every security header |
| `frontend/src/lib/manuscript.ts` | `getProse()` and the `ProseChapter`/`ProseScene` types |
| `frontend/src/lib/manuscript-file.ts` | the pure part: `manuscriptText`, `manuscriptMarkdown`, `manuscriptFile` (a byte-order mark before a .txt), `paragraphs`, `escapeMarkdownLine`, `manuscriptFileName`, `FILE_KINDS`, `SCENE_BREAK` |
| `frontend/src/lib/save-file.ts` | `saveFile()`: the Blob, the hidden link, the object URL let go 40 s later |
| `frontend/src/components/ManuscriptDownload.tsx`, `.module.css` | the card: two buttons, both held while a file is made, a status line naming the file, a refusal in the server's words |
| `frontend/src/pages/editor/ManuscriptView.tsx` | shows the card below Add a Chapter once there is a chapter |
| `frontend/src/content/site.ts`, `content/icons.ts` | the card's words (`editor.manuscript.download`), a `download` icon |
| `frontend/package.json` | `marked` 18.1.0 (MIT), a dev dependency: the tests read the Markdown back with it; the site never loads it |

### What the file holds

The book as a reader would have it: the story's title, each chapter's
heading as the editor shows it (its title in title case, or "Chapter 2"),
the prose, and `* * *` between two scenes of a chapter. Scene titles,
summaries and the rest of the outline stay in BookLife, and a scene with no
words adds nothing. Paragraphs are the blank lines the writing page asks
for; a line break inside a paragraph stays one. The .txt keeps the prose as
typed and starts with a UTF-8 byte-order mark, so Word and Notepad open it
without asking about the encoding. The .md has `#` for the title and `##`
for chapters.

Markdown would read some prose as something else: four leading spaces as
code, `# ` as a heading, `1. ` as a list, `<b>` as HTML, `[x](y)` as a link,
`---` under a line as a heading's underline. `escapeMarkdownLine` drops
leading spaces, escapes `\`, `` ` ``, `~`, `|`, `<`, `>`, `[`, `]` and `&`
wherever they are, and escapes the first mark of a line that would open a
heading, a list, a rule or an underline. Asterisks and underscores are left
alone: plain text writes *emphasis* that way, and Markdown reads it the
same. The tests prove it with a real parser: a scene of thirty-odd hostile
lines comes back from `marked` as headings and paragraphs only, with the
same words as the .txt.

The file name is the title as shown, without the characters any file system
refuses, control characters or direction marks (a right-to-left override,
U+202E, can make a name show another extension than its real one), at most 100 characters, and
never empty (`Manuscript`) or a Windows device name (`Con Manuscript.txt`).

### Also: the Tesni journey records her poses

The full browser run failed twice while this step was checked, both away
from it. Tesni's journey (step 25) sampled her pose once after "Call
Tesni" and expected `run`; under the whole suite the sample could land
after her dash in, when she was already crouching (4 failures in 16 runs
of it, repeated alongside each other). A `MutationObserver` now records
every pose in the page, and the journey asks whether `run` was among them:
16 of 16. The other failure, the 26a header journey on the phone, was
Playwright's own ("not a zip file", from its trace), not an assertion, and
passed when run again.

**Verified**

- The backend: the route (200, 404 for five hostile ids, 500, every
  security header, `no-store`), the service (malformed ids never reach the
  database) and the repository with a fake database; the repository against
  the Docker Postgres: chapters in order, each scene's exact prose
  (injection strings included), an empty chapter, nothing of another
  account's in either direction. Backend `npm run check` with the database:
  1092 tests (108 files), coverage 99.95 / 99.43 / 100 / 100.
- The frontend: the formatter (exact .txt and .md, every escape, the
  `marked` round trip, paragraphs, file names with path tricks, reserved
  names and direction marks), `saveFile` (the bytes start EF BB BF, the link
  leaves the page, the URL is released after 40 s, not before), the card
  (both formats, the busy state, a refusal clearing an earlier success, a
  hostile title, axe before and after) and the view (no card without a
  chapter). Frontend `npm run check`: 876 tests (81 files), coverage
  97.99 / 92.91 / 97.8 / 99.09.
- A browser journey on a phone and a desktop: two real Chromium downloads,
  their names and their contents byte for byte (the .txt with its
  byte-order mark, a hostile line as plain text in one and escaped in the
  other), the only requests two GETs of the prose, no sideways scroll. The
  editor's axe journey, colour contrast included, now covers the card.
- Full-page screenshots of the card on both, looked at.
- Every browser journey, run alone: 99 passed, 3 skipped by design, 2.8
  minutes. A run with lint and the typecheck going alongside timed out
  three phone journeys, none of them this step's; alone they passed.

**Not verified**

- Live since Rick's PR #15 (2026-10-07, about 00:15 UTC): the site's script
  name matched the local build's, and the new route answered 401 signed out
  once Render had redeployed (a 404 seconds before, from the old instance).
  Nothing has been downloaded there signed in yet.
- The files in Word, Google Docs, Pandoc or Obsidian: only `marked` has read
  the Markdown, and nothing has opened the .txt but Node.
- Firefox and Safari downloads (a `download` link to a Blob is standard,
  but not run there).
- A long book: the response size and the time to make the file for
  hundreds of scenes were not measured.
- Rick's dev servers were not running, so the card was seen only in the
  journeys' production build with a stand-in API.

## Step 28 · The binder and the corkboard, after Scrivener

Rick asked Claude to look at Scrivener and said what he wanted: "some kind
of planning corkboard for the outlining", and the editor "similar where you
have all the chapters and such on the left and you can click through the
like separate little books that you open and type in". Claude's notes on
Scrivener are in `brain/references/scrivener.md`; Rick approved the plan
("yes all this makes sense"), dnd-kit included. No migration: order,
summary and point of view were already stored.

### 28a · The binder

```mermaid
flowchart LR
  shell["StoryPage<br/>loads the story and the manuscript once"] --> rail["EditorNav (the rail)"]
  rail --> parts["The parts<br/>Overview · Manuscript · Corkboard · Beat Sheet"]
  rail --> binder["Binder<br/>chapters ▸ scenes, the current one marked"]
  rail --> counts["The counts"]
  binder -- "a scene" --> write["/stories/:id/write/:sceneId"]
  binder -- "+ a scene" --> api["POST /api/chapters/:id/scenes<br/>then the tree again, then the new scene"]
  shell --> view["The view the address names"]
```

`components/Binder.tsx` stands in the rail between the parts and the
counts on a wide screen; on a phone the rail's tabs are followed by a
"Chapters and scenes" button that opens the same tree as a drawer from the
left (a `<dialog>`, closed by Close, Escape, a tap outside or any move).
The parts keep their own navigation landmark; the binder is its own,
"The Book". On a wide screen the rail stays in view and only the binder
scrolls (28d), keeping the scene being written in view. Two layout bugs
were found in the browser and fixed: wrapping the parts in their own
`<nav>` let the tabs widen a phone's page to 517 px (the wrapper now may
shrink, `min-width: 0`), and the global `.btn` style, which comes later in
the built stylesheet than any module's, kept the drawer's button showing
on a desktop (the button is hidden through a wrapper).

The browser journeys gained `underLivePolicy(page)` in `e2e/helpers.ts`:
pages served with the live site's Content-Security-Policy from
`vercel.json` (`vite preview` sends none; `upgrade-insecure-requests` left
out, the preview being plain http), any refusal logged as a console error,
which every journey already fails on. A journey proves it bites: an inline
style sheet is refused.

### 28b, 28c · The corkboard, by chapter and by point of view

```mermaid
sequenceDiagram
  participant W as The writer
  participant B as CorkboardView (dnd-kit)
  participant L as lib/corkboard.ts (pure)
  participant A as The API
  W->>B: picks up a card (pointer, finger, or Space on its handle)
  B->>L: moveAcross / moveWithin as it is carried
  W->>B: drops it
  B->>L: chapterMove(start, end) or povMove(start, row)
  alt another chapter
    B->>A: PATCH /api/scenes/:id { chapterId }
  end
  alt by chapter
    B->>A: PUT /api/chapters/:id/scenes/order
  else by point of view
    B->>A: PATCH /api/scenes/:id { povCharacterId }
  end
  B->>A: the manuscript again (the rail and the binder follow)
```

| Path | What |
| --- | --- |
| `frontend/src/pages/editor/CorkboardView.tsx`, `.module.css` | the view: the switch (By chapter, By point of view; `?by=pov` in the address), the legend, a cork panel per chapter or per member of the cast, the cards (number, title, synopsis, whose eyes, where, tension, words, Write, Edit), the drag overlay; announcements by scene name |
| `frontend/src/lib/corkboard.ts` | pure: `columnsByChapter`, `columnsByPov`, `columnOf`, `moveAcross`, `moveWithin`, `chapterMove`, `povMove`, `bookNumbers`, `povColour` |
| `frontend/src/router.tsx` | `corkboard` in the outline's place, `outline` redirecting there |
| `frontend/src/content/site.ts`, `icons.ts` | `editor.corkboard` (the outline's words, moved and added to), `corkboard` and `grip` icons |
| `frontend/package.json` | `@dnd-kit/core` 6.3.1, `@dnd-kit/sortable` 10.0.0, `@dnd-kit/utilities` 3.2.2, MIT |

What a card is dropped on took three tries, each found by the browser
journey on a real board. dnd-kit's default (closest corners) rarely picked
a wide, empty chapter; preferring whatever is under the pointer helped, but
a card carried across one chapter on the way to another still landed in
the first now and then, because the board's measurements went stale as the
card moved between columns. The fix is dnd-kit's own pattern for several
lists: measure throughout the drag (`MeasuringStrategy.Always`, one
constant object: a fresh one each render measured forever and hung the
page), the pointer first, the nearest card inside a column, and the last
answer while the board settles. The journey then passed 10 of 10.

Two things in the journey had to wait the way a person does: dnd-kit
listens for the arrow keys a tick after a card is picked up and measures
where the cards are over the next frames, so the keyboard step waits for
each announcement ("The Gate: Night, The Turning.") before the next key,
and the mouse pauses after lifting and before dropping.

A character's colour follows when they joined the cast (`createdAt`), so
adding one never repaints the others; the rows follow the cast's order
(by name, from the API).

**Verified**

- Frontend `npm run check`: 912 tests (83 files), coverage 97.66 / 92.29 /
  97.62 / 98.76: the binder (tree, current scene kept in view, closing,
  adding a scene and a chapter, a refusal, the states, the drawer, hostile
  titles, axe), the corkboard's pure logic (14 tests), the view (cards,
  numbers, colours, legend, the handle and its instructions, editing, every
  kind of drop and non-drop through the DndContext's own handlers, a
  refusal, the announcements, the point-of-view rows and their drops,
  hostile text, axe both ways).
- Every browser journey, run alone: 105 passed, 3 skipped by design. New:
  the live policy refusing an inline style sheet; the binder on a phone and
  a desktop; the corkboard dragged by mouse into an empty chapter and
  within one, by keyboard, and between point-of-view rows, under the live
  policy, 10 of 10 repeated. The editor's axe journey covers the corkboard
  both ways.
- Full-page screenshots on both sizes, looked at: the binder, the drawer,
  the corkboard by chapter and by point of view.

**Not verified**

- Live: step 28 is on `dev`.
- A real finger on a real phone (the journeys emulate a phone's size and
  touch, but drag with a mouse); Firefox and Safari.
- dnd-kit's autoscroll: the drag journey uses a window tall enough to see
  every card and where it goes.
- A long book on the corkboard (hundreds of cards) for speed.
- Rick's dev servers were not running; everything was seen in the
  journeys' production build with a stand-in API.
- Art Grab's "says there is nothing yet" page test failed once in one full
  run under load and passed alone and on the rerun; not chased.

## Step 29 · A scene's status, and a chapter read as one

The two things step 28 left from Scrivener (`brain/references/scrivener.md`),
which Rick then asked for as "the 2 changes that need a db change": status
stamps on the corkboard's cards, which need a column (V11), and Scrivenings,
a chapter's scenes read and written as one text, which need none. The work
sat on its own branch, `wip/step-29-status`, so that nothing needing V11
could reach `main` before Neon had it. Rick restarted the session halfway;
on his words "apply migration V11 to Neon" it went to Neon on 2026-10-07 at
02:23 UTC (`flyway info` before: 1 to 10 Success, 11 Pending; live health
said `schemaVersion` 11 within seconds). The code then live names its
columns in every scene query and V11's column is nullable with no default,
so the old code and the new column were safe together.

### 29a · Where a scene has got to (V11), stamped on its card

```mermaid
flowchart LR
  form["SceneDetailsForm<br/>Status: none, To Do … Done"] -- "PATCH /api/scenes/:id { status }" --> zod["scenes.schemas<br/>one of five, or null"]
  zod --> repo["scenes.repository<br/>CASE WHEN given THEN $14 ELSE s.status"]
  repo --> pg[("scenes.status<br/>V11 CHECK")]
  pg -- "the manuscript tree" --> card["Corkboard card<br/>a stamp in its own ink"]
```

| Path | What |
| --- | --- |
| `backend/db/migration/V11__scene_status.sql` | `scenes.status` TEXT, CHECK in `to_do`, `in_progress`, `first_draft`, `revised`, `done`; NULL is no status |
| `backend/src/server/features/scenes/*`, `chapters.repository.ts` | the five words in zod (`SCENE_STATUSES`), null to clear, left alone when not sent; `status` in every scene the API returns, the manuscript tree's included |
| `frontend/src/lib/manuscript.ts` | `SCENE_STATUSES`, `SceneStatus`, `isSceneStatus`; `detailsOf` and `diffSceneDetails` send a status only when it changed and only one the API knows |
| `frontend/src/components/SceneDetailsForm.tsx` | a Status field ("Where it has got to"), "No status yet" first |
| `frontend/src/pages/editor/CorkboardView.tsx`, `.module.css` | the stamp at the foot of a card (and on the card being carried): upper case, a double rule, turned 4°, one ink per status (grey, amber, blue, violet, green; 5.8:1 to 7.3:1 on the card's white), read as "Status: First Draft" |
| `frontend/src/content/site.ts` | `sceneStatuses` (title case), the form's and the card's words |

### 29b · A chapter read as one

```mermaid
sequenceDiagram
  participant W as The writer
  participant V as ChapterView
  participant S as StoryPage (the tree)
  participant A as The API
  W->>V: Read as one (manuscript card or binder)
  V->>S: the chapter and its scenes, in order (no fetch)
  V->>A: GET /api/scenes/:id for each scene not yet on the page
  A-->>V: each scene's prose
  W->>V: types in a scene
  Note over V: useSceneAutosave: 1.5 s after the last change,<br/>Ctrl+S, or leaving the page
  V->>A: PATCH /api/scenes/:id { body }
  A-->>V: the scene as kept
  V->>S: withScene: the counts follow, nothing refetched
```

| Path | What |
| --- | --- |
| `frontend/src/pages/editor/ChapterView.tsx`, `.module.css` | `/stories/:id/chapters/:chapterId`: the chapter's number, title, count and summary; every scene on one sheet with `* * *` between (a separator named "Scene break"), each a heading, an "On its own" link to the writing page, and a box as tall as its words (sized from `scrollHeight`, again when the window changes width); previous and next chapter; a fresh page for each chapter |
| `frontend/src/pages/editor/autosave.ts` | `useSceneAutosave(sceneId, patch, onSaved)`, taken out of the writing page, which now uses it too |
| `frontend/src/router.tsx` | `chapters/:chapterId` among the editor's views |
| `frontend/src/components/Binder.tsx`, `.module.css` | a book icon on each chapter's row, "Read The Turning as one", marked and kept in view while that chapter is read |
| `frontend/src/pages/editor/ManuscriptView.tsx`, `.module.css` | "Read as one" beside "Add a scene" on a chapter with scenes |
| `frontend/src/components/EditorNav.tsx` | the rail counts the chapter page as the Manuscript, as it does the writing page |

Three things were found on the way. Moving the autosave into a hook showed
that the writing page re-armed its timer on every render only because its
`onSaved` was a new function each time; written cleanly, words typed while a
save was still on its way would have waited for the next keystroke. The
hook keys its timer on the patch and the save state, and a test with a slow
save holds it (it fails with the save state left out). Second, the page
keeps every scene it has fetched and fetches only scenes new to it, so a
save, or a scene added from the binder, never reloads what is being typed.
Third, the screenshots showed the global `textarea.input` (a 9rem minimum
and a resize grip) outranking the page's own box; the rule is now
`.scene .body`.

**Verified**

- Frontend `npm run check`: 939 tests (85 files), coverage 97.7 / 92.34 /
  97.68 / 98.79; `ChapterView.tsx` 100% of lines, the hook fully covered.
  New: the five statuses and hostile strings never sent; the form's Status
  set and cleared; the stamp on a card and after an edit; the hook (waits,
  restarts, saves once, Ctrl+S while a save is away, a slow save then newer
  words, a refusal, the flush on leaving); the chapter page (order, breaks,
  counts, one fetch per scene, saves per scene, Ctrl+S, a refusal under its
  scene, leaving with words pending, the next chapter fresh, no scenes, no
  chapter, prose or tree out of reach and tried again, the box growing,
  hostile text, axe); the binder's link and mark; the rail; the router.
- Backend `npm run check` against the Docker Postgres (already at V11):
  1095 tests (108 files), none skipped, coverage 99.95 / 99.43 / 100 / 100.
- Browser journeys: the editor's on a phone and a desktop, including a
  status set from a card and read back from its stamp, the new chapter
  journey (in from the manuscript, two scenes written and saved, a box
  grown, a reload, the next chapter, back through the binder, under the live
  policy), and axe with colour contrast on the chapter page and the amber
  stamp. Every journey together, twice: each run failed one journey
  away from step 29 that passed alone (and the first, the first editor
  journey's link count, fixed); see the session summary.
- Full-page screenshots, looked at: the corkboard with all five stamps
  (desktop), the chapter page (phone and desktop, before and after the
  textarea fix), the manuscript's cards with "Read as one".
- Neon: Flyway `migrate` and `validate`, live health at 11.
- **Firefox and Safari's engine, at last** (Docker, `mcr.microsoft.com/playwright:v1.63.0-noble`;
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

**Not verified**

- Live: on the branch, then `dev`, waiting for Rick's merge to `main`.
- A chapter of many long scenes for speed (each scene is one request).
- Two scenes saved in the same instant: each save hands the tree the
  latest render's copy, so one count could lag until the next save.

## Step 30 · Firefox and Safari

The first run in Firefox and WebKit, Safari's engine (step 29), left five
things to look into and seven the test harness could not do. Rick took the
plan with "go ahead" on 2026-10-07. Of the five, two were the site's: the
beat sheet's explanation running off an iPhone (30a) and the corkboard's
autoscroll standing still (30b). The other three were the harness's
(30c): Art Grab's picture was a corrupt PNG in the journeys themselves, and
the story "deleted in Safari" and Tesni's timeouts were headless Firefox
and WebKit painting the moving forest at a frame or two a second. Before
the work, step 29's three backend tests were run through Prettier: they
had gone in unformatted, so CI's format check was failing on `dev` and
`main`.

### 30a · The beat sheet's explanation, on an iPhone

The "?" beside a beat opens a bubble 26rem wide (less on a narrow window),
hung from the "?" itself. Where the "?" fell, after the beat's name and its
pill, decided where the bubble started; on an iPhone 14 (390 px) it began
mid-card and ran 206 px off the screen. Below 60rem the bubble now hangs
from the whole head of the card, as wide as the card at most, wherever the
"?" has wrapped to; on a wide screen it is as it was, its right edge on
the "?".

| Path | What |
| --- | --- |
| `frontend/src/pages/editor/BeatsView.module.css` | `.beatHead` holds the bubble below 60rem, `width: min(26rem, 100%)`; `.tip` holds it from 60rem |
| `frontend/e2e/editor.spec.ts` | the beat sheet journey checks the open bubble's right edge against the card and the window, and the page for sideways scroll: 596 px on a 390 px screen before the fix |

### 30b · A carried card scrolls the page in Firefox and Safari

dnd-kit scrolls the window under a card carried to its edge with a
`scrollBy` every 5 ms. The site's `html { scroll-behavior: smooth }` makes
each call a smooth scroll; Chromium adds them up, Firefox and WebKit start
each one over, and the page never moved. While a card is carried the
board carries `data-carrying`, and `html:has(.board[data-carrying])` sets
scrolling to `auto`; once the card is put down, smooth scrolling is back
for everything else.

| Path | What |
| --- | --- |
| `frontend/src/pages/editor/CorkboardView.tsx`, `.module.css` | `data-carrying` on the board while a card is held; the rule that rests smooth scrolling |
| `frontend/src/pages/editor/CorkboardView.test.tsx` | the mark set on lifting, gone when the drag ends or is cancelled |
| `frontend/e2e/editor.spec.ts` | the autoscroll journey asks for motion whatever its project asks for, so it runs with smooth scrolling on: failed in WebKit before the fix, passes in Firefox and WebKit after |

### 30c · The journeys in Firefox and Safari, from Docker

```mermaid
flowchart LR
  npm["npm run e2e:browsers<br/>tools/browsers/run.mjs"] -- "docker run<br/>frontend read-only" --> img["mcr.microsoft.com/playwright<br/>(the frontend's Playwright version)"]
  img -- "inside.sh: copy, npm ci, vite build" --> pw["playwright.browsers.config.ts<br/>firefox · safari · iphone<br/>reduced motion · 60 s"]
  pw -- "the same e2e/*.spec.ts" --> site["vite preview :4174<br/>the API answered in the browser"]
  pw -- "log, screenshots, traces" --> out["tools/browsers/out/<br/>(not in git)"]
```

What the rest of the first run's failures turned out to be:

- **No graphics card.** Headless in the Playwright image, Firefox paints
  the home page at 2.2 frames a second and WebKit at 0.2 to 1.1 while the
  forest moves (48 animations under a mist of three large SVG blurs inside
  a mask whose clearings move with the pixies); with reduced motion, both
  at 60. Every click waits on a frame, so journeys timed out at clicks: the
  story journey in Safari, Tesni (her hunt needs sixty frames a second),
  and the corkboard and characters journeys in the first run. The three
  projects now ask for reduced motion, a mode the site already has. Even
  then each change to a page costs one full repaint in WebKit, 1.7 to 4.3 s
  a click, so the story journey reached its last check at 30.1 s, after the
  delete had worked (its trace: the dialog, "Keep it", "Delete it", the
  DELETE, back on the shelf): the config gives these engines twice
  Chromium's budget. WebKit's Windows build was tried and dropped: 1.5 s a
  frame even with nothing moving. Firefox will not start on this machine.
- **Art Grab's stand-in picture** was a 4 × 3 PNG whose IDAT chunk had a
  bad checksum and deflate data that would not inflate. Chromium drew what
  it could; Firefox called it corrupt, so its preview never counted as
  drawn. Now a whole one, made and checked chunk by chunk.
- **The harness:** clipboard permissions only Chromium knows (now granted
  there alone, and the text the page hands the clipboard checked in every
  engine); the finger drag's CDP touch session, Chromium's own (skipped
  elsewhere); a picture preview's `blob:` address, which WebKit reports as
  a request (one of the site's own is allowed); phones told by device
  (`isPhone(info)`), not by a project named `phone`.
- **Found on the way:** the corkboard drag journey's 1500 px window put the
  empty chapter in autoscroll's band at the window's foot; Firefox, a
  quarter-second a mouse step, scrolled it away before the drop. The window
  is now 2600 px, taller than the board, as the journey's own comment
  intended.

| Path | What |
| --- | --- |
| `frontend/playwright.browsers.config.ts` | Firefox desktop, Safari desktop, iPhone 14; reduced motion; twice the time budget |
| `tools/browsers/run.mjs`, `inside.sh` | `npm run e2e:browsers [-- options]`: Docker, the image matching the frontend's Playwright, three workers (six filled Docker's 8 GB and hung its engine for an hour), the log and the failures' leftovers copied out of the container |
| `frontend/e2e/helpers.ts` | `isPhone(info)`; a `blob:` address of the site's own counts as staying on the site |
| `frontend/e2e/*.spec.ts` | `isPhone` throughout; the Family invite's clipboard; the finger drag Chromium only; the forest's two motion journeys and the autoscroll ask for motion; Tesni's hunt skipped where motion is reduced, with the reason; the corkboard drag at 2600 px |
| `frontend/e2e/art.spec.ts` | a whole PNG |
| `package.json`, `.gitignore`, `frontend/tsconfig.e2e.json` | the script; `tools/browsers/out/`; the config typechecked |

**Verified**

- Frontend `npm run check`: 940 tests (85 files), coverage 97.7 / 92.34 /
  97.68 / 98.79. A first run failed two Art Grab tests this step did not
  touch (a text not found within the default second, under load); both
  passed alone and in the whole check run again.
- Backend `npm run check` with the Docker Postgres at V11: 1095 tests (108
  files), coverage 99.95 / 99.43 / 100 / 100. Root `format:check` clean.
- Chromium journeys (`npm --prefix frontend run e2e`): 110 passed, 4
  skipped, run alone. One earlier run failed 7 phone journeys while the
  hung Docker engine came back to life under it; rerun quiet, all passed.
- Firefox and WebKit (`npm run e2e:browsers`, three workers, 9.7 minutes):
  160 passed, 11 skipped, none failed. The 11 by design: five of
  journeys for the other kind of screen (phone-only on the desktops,
  desktop-only on the iPhone), Tesni's hunt in all three projects, the
  finger drag in all three. The run before the last two fixes: 157 passed,
  3 failed (the story journey's budget in Safari and on the iPhone, the
  corkboard drag in Firefox).
- Each fix shown failing first: the beat sheet check on the iPhone (596 px
  against 372), the autoscroll journey in WebKit; frame rates measured in
  the Docker image and in WebKit on Windows; the corkboard's layout
  sampled for four seconds (steady, so not fonts); the PNG decoded.

**Not verified**

- Real devices: whether Safari on an iPhone or a Mac, and Firefox on a
  desktop with its graphics card, move the forest smoothly; headless
  numbers say nothing either way about a real one. Tesni's hunt has run in
  Chromium only. Rick has no iPhone, so Safari stays unchecked.
- `tools/browsers/run.mjs` has no tests of its own: it builds one `docker
  run`, and the runs above are its test.
- Live: merged (PR #19), and the live site serves the new bundle with
  health at 11; nothing was clicked through there.

**Afterwards:** `gitleaks-action` 2 → 3 by hand on `dev`. Dependabot's four
PRs from 2026-10-04 were already closed when their branches were to be
deleted (the grouped majors that could not install, `upload-artifact` 7
already in, and gitleaks).


## Step 31 · Characters of their own, and the sketch

Rick's request (2026-10-18, relayed from another session): review the app
and its security, pay attention to the character section ("it should be its
own thing where characters created can be viewed separate from the stories
they are associated with"), add a character sketch section, allow character
ideas outside a story, and lose none of the data already in use. The review's
findings are in the session summary; this step is the build. Rick's
instruction for the end: commit locally, do not push, and write a summary.

**What was off.** A character could not exist without a story (V1's
`story_id NOT NULL`); `/characters` was only a shelf of stories headed "Whose
Story?"; a profile's address carried the story; a character could not move;
and the profile had no place for appearance, voice, wants or wounds, which
the Workshop card promised and the notes hint quietly asked for.

**Migration V12** (`V12__characters_outside_stories.sql`), additive and
reversible: `story_id` may be NULL; seven sketch columns with `DEFAULT ''`
and length checks (`tagline` 200, the six prompts 5 000); the story key named
`characters_story_fkey`; two indexes (everyone by name, the sketches). No
existing row changes. Applied to the local Docker database (the one
existing character row read back unchanged, still in its story, sketch
empty). **Not on Neon yet:** it goes there before `main` deploys this code,
as every migration has.

**Created and changed**

| Path | What |
| --- | --- |
| `backend/db/migration/V12__characters_outside_stories.sql` | the migration above, with its reasons in comments |
| `backend/src/server/features/characters/characters.schemas.ts` | the seven sketch fields on create and update; `NewCharacterSchema` (a body with an optional `storyId`, null for a sketch) for `POST /api/characters`; `UpdateCharacterSchema` takes `storyId` (a UUID or null) |
| `…/characters.errors.ts` | two codes more: `story_not_found` (a 400 on `storyId`) and `in_story` (a move refused while a scene, a tie or a picture names them) |
| `…/characters.repository.ts` | every read LEFT JOINs the story's title; `listAll` (summaries with `storyArchived`); `create` takes a story or null; `update` sets the story through `CASE WHEN $16 THEN $17 ELSE story_id END`; a foreign-key refusal is translated by its constraint (the story key) or by the table that refused (scenes, ties, pictures) into words |
| `…/characters.service.ts` | `listAll`, `createAnywhere`; the cast route's `create` still answers "No such story." (404) for the address, by turning `story_not_found` into `not_found` |
| `backend/src/app/api/characters/route.ts` | new: `GET` everyone, `POST` a character in a story or a sketch (201, `Location`) |
| `frontend/src/lib/characters.ts` | `Character` gains `storyId: string \| null`, `storyTitle` and the sketch; `CharacterSummary`; `listAllCharacters`, `startCharacter`, `isSketch`, `groupByStory` (pure: sketches by name, then stories by title, put-away last); `draftOf`/`diffCharacter` carry the story ('' for none → null) and the sketch |
| `frontend/src/pages/CharactersPage.tsx` | `/characters` rebuilt: everyone, in one request; "Character Sketches" (cards and a "Start a Sketch" form: name and a line) then "In Their Stories" (each cast under its title, the title a link, "Put away" marked) |
| `frontend/src/pages/CharacterPage.tsx` | answers `/characters/:characterId` as well as the story address; header says the story (a link) or "A sketch: not in a story yet."; a Story picker (the shelf, plus the current story if put away); "The Sketch" fieldset with the seven prompts; ties and pictures only for a character in a story; a save that moves them out of the address's story carries on at their own address; delete goes back to where the writer came from |
| `frontend/src/router.tsx` | `characters/:characterId` |
| `frontend/src/content/site.ts` | the Workshop card's words; `characters.all`, `characters.profile.sketch`, the story picker's words; the roadmap line |
| `frontend/src/test/fake-api.ts` | `makeCharacter(storyId \| null)`; `GET/POST /api/characters`; the story title joined in; `PATCH storyId` refused as the real keys would (a scene's point of view, a tie, a picture) |
| `frontend/e2e/characters.spec.ts`, `journeys.spec.ts` | five journeys (see Verified); the Workshop drop-down expects "Characters" |
| `brain/…`, the two READMEs | overview, features README, the feature's README, the command reference (health at 12), the end-to-end checklist, decision log, this step |

### Where a character lives now

```mermaid
flowchart LR
  subgraph Website
    A["/characters · everyone<br/>sketches, then each story's cast"] -->|a name| P["/characters/:characterId<br/>profile + The Sketch + Story picker"]
    S["/stories/:id · CastSection"] -->|a name| Q["/stories/:id/characters/:characterId<br/>the same page, under the story"]
    A -->|Start a Sketch| P
  end
  subgraph API
    A -->|GET, POST| E["/api/characters"]
    S -->|GET, POST| L["/api/stories/:id/characters"]
    P -->|GET, PATCH storyId, DELETE| O["/api/characters/:id"]
    Q --> O
    E --> SVC[characters.service]
    L --> SVC
    O --> SVC
    SVC --> REPO[characters.repository]
  end
  subgraph Postgres
    REPO --> T[(characters<br/>story_id NULL = a sketch<br/>+ 7 sketch columns)]
    T -. "characters_story_fkey (story_id, account_id)" .-> ST[(stories)]
    SC[(scenes.pov)] -. "(id, story_id, account_id)" .-> T
    RL[(character_relationships)] -. "(id, story_id, account_id)" .-> T
    AR[(art_assets.character_id)] -. "(id, story_id, account_id)" .-> T
  end
```

Three things the picture settles:

1. **A sketch is a character before its story**, not another kind of thing.
   The same row, profile, prompts and address serve it before and after it
   is placed; placing it is one `PATCH { storyId }`.
2. **The story's keys do the holding.** Nothing in code checks whether a
   character may leave their story: scenes, ties and pictures reference
   `(id, story_id, account_id)`, so Postgres refuses the move while any of
   them names the character, and the repository turns the refusing table's
   name into the sentence the page shows. A sketch (NULL story) matches none
   of those keys, so it can be none of those things until placed.
3. **Two addresses, one page.** Under a story the page still treats a
   character who is not in that story as not there (a link never lies); at
   the character's own address it needs no story, which is the only address
   a sketch has.

**Security built in with the step**

| Threat | Defence | Tested in |
| --- | --- | --- |
| A sketch placed in, or a character moved to, another account's story | the composite key `characters_story_fkey (story_id, account_id)`; the repository answers "That story is not on your shelf." | `characters.repository.integration.test.ts`, `schema.integration.test.ts` (V12) |
| Another account's sketch read, listed, moved or deleted | every query has `AND account_id = $n`; `listAll` is per account | integration test ("never shows, changes or deletes another account's character") |
| A move that would orphan a scene's point of view, a tie or a picture | the referencing keys refuse the `UPDATE`; translated per table | integration test (three tables, and free once untied), schema test |
| Injection through the seven new fields or `storyId` | parameter binding only; `storyId` must be a UUID or null before any query | repository (seven hostile strings in every field), schemas, service |
| Oversized or wrong-typed sketch text, unknown keys | strict zod objects with V12's limits; Postgres's CHECKs behind them | `characters.schemas.test.ts`, schema test |
| A tagline or name rendered as markup on the new page | React text nodes only | `CharactersPage.test.tsx`, the hostile-name journey (an `<svg onload>` name and a `<script>` tagline stay text) |
| The new route reachable signed out | `authenticate()` first; the walker picks the new `route.ts` up by itself | `signed-out.test.ts` |

**Verified**

- Backend `npm run check` against the Docker Postgres at V12: 1138 tests
  (109 files), coverage 99.95 / 99.44 / 100 / 100. The repository's
  integration tests prove, on a real Postgres, the sketch created and
  listed, the move in, between and out, the refusals by scene, tie and
  picture with their exact messages, and freedom once untied; the schema
  test proves V12's shape (nullable story, the seven CHECKs and their
  NOT NULL, the named key, the two indexes, and that a sketch cannot be a
  point of view, a tie or a picture).
- Frontend `npm run check`: 961 tests (85 files), coverage 97.77 / 92.29 / 97.73 / 98.82; a first run failed only the router test, which lists every route and now names the new one.
- Chromium journeys (`npm run e2e`): the full run 108 passed, 4 skipped by design, 6 failed, all six in the new characters spec on phone and desktop (its Story label lookup also matched Backstory, and the refused move is a 400 the browser logs); both fixed in the spec, which then passed alone, 10 of 10, on phone and desktop; the 108 others were not touched. The five character
  journeys: a sketch started on `/characters`, opened at its own address,
  two prompts filled, placed in the story (the Relationships section
  appears), met in the story's cast on `/characters` and on the story
  page; the cast flow as before (add, open, edit, delete with the dialog
  cancelled first); a point-of-view character refused the move with the
  reason shown; refusals in the API's words and hostile names kept as
  text on both pages; axe with real colour contrast on `/characters`, a
  story, a profile and a sketch.
- V12 applied to the local database with `npm run db:migrate`; the one
  existing character row read back unchanged.

**Not verified**

- The live site and Neon: nothing pushed, by Rick's instruction. V12 is
  not on Neon; it must be before `main` deploys this code (the new queries
  read the new columns; without it every character request would fail).
- In Claude's browser pane against the dev servers: not clicked through
  this session (the servers were not running); the journeys above stand
  in, with the API answered in the browser.
- Firefox and WebKit (`npm run e2e:browsers`): not run this step.


## Step 32 · Deleting a story asks about its cast

Rick's follow-up to step 31, the same day: "Should deleting a story keep
its characters as sketches instead of deleting them? should prompt the user
to see which but shoud be an avail option." Same rules: nothing that could
lose data, the safe choice as the default, tests for both paths, a local
commit, no push.

**Migration V13** (`V13__story_delete_keeps_cast.sql`): the story key on
`characters` drops its cascade and becomes `ON DELETE SET NULL (story_id)`.
No row changes; reversible with the same two statements the other way.
Applied to the local Docker database; the key reads `SET NULL`; the one
existing character row unchanged.

**Created and changed**

| Path | What |
| --- | --- |
| `backend/db/migration/V13__story_delete_keeps_cast.sql` | the key's delete action, with the reasons |
| `backend/src/server/features/stories/stories.schemas.ts` | `DeleteStoryQuerySchema`: `characters` is `keep` (default) or `delete`, nothing else |
| `…/stories.repository.ts` | `remove(accountId, id, cast)`: one statement, a data-modifying CTE that deletes the cast when asked, then the story; the row count is the story's |
| `…/stories.service.ts` | `remove` parses the query (a wrong choice is `invalid`, 400) and hands the choice on |
| `backend/src/app/api/stories/[id]/route.ts` | `DELETE /api/stories/:id[?characters=keep\|delete]` |
| `frontend/src/lib/stories.ts` | `deleteStory(id, cast = 'keep')`; only `delete` travels, as `?characters=delete` |
| `frontend/src/pages/editor/OverviewView.tsx`, `.module.css` | two radios in the delete dialog, "keep them as sketches" checked by default |
| `frontend/src/content/site.ts` | the dialog's words: what goes, and the two choices |
| `frontend/src/test/fake-api.ts`, `StoryPage.test.tsx`, `lib/stories.test.ts`, `e2e/stories.spec.ts` | both paths; the journey chooses "delete them too" and reads the choice off the request |
| `brain/summary.md` | **new:** the running summary for Rick (newest first, state at a glance), to be presented on "continue" |

### What a deleted story takes, and what it leaves

```mermaid
flowchart TD
  D["Delete This Story for Good?"] --> C{Its characters}
  C -->|"Keep them as sketches (default)"| K["DELETE /api/stories/:id"]
  C -->|"Delete them too"| X["DELETE /api/stories/:id?characters=delete"]
  K --> S[(stories row gone)]
  X --> CG[(characters of the story gone first)] --> S
  S -->|"V1, V4, V5, V9 cascades"| G[(chapters, scenes, beats, ties, pictures gone)]
  S -->|"V13: ON DELETE SET NULL (story_id)"| L[(characters left: story_id NULL = sketches)]
```

Two things the picture settles:

1. **The safe choice is the database's default.** Whatever the API is sent,
   a story's deletion cannot take its characters unless they were deleted
   on purpose first. A client that forgets the choice keeps them.
2. **Both paths are one statement.** The delete-them-too path deletes the
   cast in a data-modifying CTE and the story in the main query; Postgres
   runs every key's action at the end of the statement, so a kept
   character's point-of-view scenes, ties and pictures (the story's) go
   with the story and the character's row is left, story cleared. Proven on
   a real Postgres with all three in place (repository integration test
   and the schema test's V13 block).

**Verified**

- Backend `npm run check` against the Docker Postgres at V13: 1148 tests (109 files), coverage 99.95 / 99.44 / 100 / 100.
- Frontend `npm run check`: 963 tests (85 files), coverage 97.75 / 92.3 / 97.66 / 98.79.
- Chromium journeys: 113 passed, 4 skipped by design, 1 failed: the sign-in page’s 320-pixel layout journey, untouched by this step, ran out of its 30 s under load (the corkboard drag journey ran beside it); rerun alone it passed on phone and desktop (1 passed (8.6s)).
- V13 applied locally; the key's `delete_rule` reads `SET NULL`; the one
  existing character row read back unchanged.

**Not verified**

- Neon has neither V12 nor V13; nothing pushed. Both go to Neon, in order,
  before `main` deploys this.
- Not clicked through in the browser pane against the dev servers.


## Step 33 · Lighter on the database

Rick's request (2026-10-18, relayed): audit and reduce BookLife's database
usage so normal use stays inside Neon's free tier (compute hours while
awake, storage, data out): no keep-alive pings, debounced autosave, pruning
of expired rows, lean queries, and graceful behaviour when the database is
away. Measure first, change additively, test both paths, commit locally,
do not push.

### What was measured, before anything changed

| Where | Found |
| --- | --- |
| Render's health check | Health Check Path is `/api/health` (step 20), and that route ran `SELECT 1` and the Flyway-version query on every probe. Render probes every few seconds while the service is awake, which is about fifteen minutes after a visitor's last request, so Neon never saw five idle minutes and stayed awake the whole time: roughly ten extra compute minutes per visit cycle. **The largest avoidable cost.** |
| Other pings | None: no scheduled workflow, no uptime monitor in the repo, no `setInterval` in the website, no pool keep-alive or validation query (`pg` Pool: max 5, idle 30 s, connect timeout 5 s, statement timeout 10 s). The only timer that calls the API by itself is the "out of reach" notice's one retry after 8 s. |
| Autosave | Debounced 1.5 s after the last keystroke, sends only the fields that differ, one `PATCH` per pause: not on every keystroke. But a failed save re-armed the same 1.5 s timer (the effect depended on the save state), so an away workshop was asked again every 1.5 s for as long as the page stayed open, refusals included; nothing was kept in the browser; the leaving-the-page send failed silently. |
| Expired rows | Sessions pruned at sign-in. Invites never pruned (used and expired rows stayed forever; small, few). |
| Queries | Every list selects what its page shows (no scene bodies in trees or cards, excerpts for notes, never picture bytes, summaries for characters); every filtered or sorted column indexed (38 indexes plus the keys); no N+1: one statement a request. |
| Storage | Local database 11 MB with no pictures. Pictures live in Postgres (`art_files`, step 18's decision): WebP at most 2000 px plus a thumbnail; at 150 to 400 KB each, the 0.5 GB free tier holds on the order of a thousand before anything else counts. `storage_key` exists for a later move. **Flagged, not changed.** Neon's own numbers were not read (access needs Rick's words). |
| Data out | Pictures `private, max-age=31536000, immutable`; the rest small JSON. |
| When away | Neon asleep: the 5 s connect timeout could fail a slow cold start with a 500 and a page saying "Could not read …" with no retry. Render asleep: the HTML waking page is non-JSON, so the "out of reach" notice with its retry appears. A refused save (400) is shown in the server's words. |

### What changed

| Path | What |
| --- | --- |
| `backend/src/app/api/health/route.ts` | `/api/health` answers `ok` without touching the database (`checks.database.status: 'not asked'`); `/api/health?database=true` is the deep check as before, 503 `degraded` when the database is down, with `schemaVersion`. Render's path stays `/api/health`, now free of Postgres |
| `backend/src/server/db/pool.ts` | `connectionTimeoutMillis` 5 s → 15 s, so a cold Neon start is waited for rather than failed |
| `backend/src/server/features/auth/auth.repository.ts`, `auth.service.ts` | `deleteSpentInvites()`: invites used or run out more than a week ago go, at sign-in, beside expired sessions; housekeeping rides on a sign-in, never on a clock |
| `frontend/src/lib/drafts.ts` | **new:** the unsaved title and prose of a scene kept in `localStorage` (`booklife:draft:<sceneId>`, with when), forgotten once the server has them; `forgetAllDrafts()` on sign-out; a malformed entry is treated as none; storage that is full or forbidden never throws |
| `frontend/src/pages/editor/autosave.ts` | a save that fails for a passing reason (no answer, a 5xx, a 429) is tried again by itself after 5 s, 15 s, 45 s, then every minute, until it lands or the writer types on; a refusal (400, 404, 401) is not tried again until the words change or the writer asks (before: every 1.5 s, forever); the draft is remembered while dirty and forgotten on success; the leaving-the-page send forgets the draft only when it lands |
| `frontend/src/pages/editor/DraftNotice.tsx`, `.module.css` | **new:** "Words Never Saved": shown above a scene's box when this browser kept words the server lacks, with Restore them (the autosave then sends them) and Discard them |
| `WriteView.tsx`, `ChapterView.tsx` | the notice above each box; the status reads "Not saved yet. Your words are safe here; trying again shortly." while retrying |
| `frontend/src/lib/auth.ts`, `components/AccountProvider.tsx` | sign-out, and a session that ended, forget every draft on the device |
| `frontend/e2e/autosave.spec.ts` | **new:** two journeys (see Verified) |
| `README.md`, `brain/docs/*` | every guide points at `/api/health?database=true` for the schema version |

### How a save survives the workshop being away

```mermaid
flowchart LR
  T[typing] -->|1.5 s pause| S[PATCH /api/scenes/:id]
  T -->|every change| D[(localStorage<br/>booklife:draft:scene)]
  S -->|200| OK["Saved."] --> F[forget the draft]
  S -->|"no answer, 5xx, 429"| R["Not saved yet… trying again shortly"]
  R -->|5 s, 15 s, 45 s, then every 60 s| S
  S -->|"400, 404, 401"| X["the refusal, in words; waits for the writer"]
  D -.->|next visit, if the server still lacks them| N["Words Never Saved: Restore / Discard"]
  N -->|Restore| T
```

Three things the picture settles:

1. **Nothing typed is lost to an away workshop.** The browser holds a copy
   from the first keystroke until the server confirms, across reloads and
   closed tabs; a failed send is tried again by itself; a refusal is shown
   and waits for the writer. The old silent fail on leaving is gone.
2. **Retrying backs off.** An away workshop is asked again after 5, 15, 45
   seconds and then once a minute, not every second and a half; a refusal
   is never retried unasked. Fewer requests, and none that cannot succeed.
3. **The health check is cheap by default.** What a host probes every few
   seconds must not reach the database; what a person checks may.

**Security built in with the step**

| Threat | Defence | Tested in |
| --- | --- | --- |
| Drafts of one writer read by the next person on a shared browser | sign-out and an ended session forget every draft; drafts hold only what the writer typed, on their own device | `drafts.test.ts`, `auth.test.ts`, `AccountProvider.test.tsx` |
| A malformed or planted `localStorage` entry | parsed defensively: only a string title or body and a valid time are accepted; anything else is forgotten | `drafts.test.ts` |
| `?database=` used to make the API query Postgres | only the exact value `true` runs the check; anything else (injection strings included) is the cheap answer | `health/route.test.ts` |
| The deep check leaking internals | unchanged: in production the error is `unavailable`, no hostnames or paths | `health/route.test.ts`, `health.test.ts` |

**Verified**

- Backend `npm run check` against the Docker Postgres at V13: 1150 tests (109 files), coverage 99.95 / 99.35 / 100 / 100.
- Frontend `npm run check`: 980 tests (86 files), coverage 97.76 / 92.33 / 97.69 / 98.79.
- Chromium journeys: 117 passed, 4 skipped by design, 1 failed (the one failure was the corkboard autoscroll drag journey on the desktop, untouched by this step and timing-bound under load; rerun alone: 2 passed (8.9s)). The two new journeys: the workshop made
  to answer 503 to saves, the page says it will try again and the words are
  in `localStorage`; the page reloaded, "Words Never Saved" offered, restored,
  the workshop back, the words land by themselves and the copy is let go;
  and words the server already has are not offered, while discarding forgets.
- The invite pruning on a real Postgres: used a day ago kept, used eight
  days ago gone, expired an hour ago kept, expired eight days ago gone.

**Not verified**

- Neon's own usage numbers (compute hours, storage) before and after:
  reading them needs Rick's words; the effect of the health-check change is
  reasoned from Render's probe behaviour and Neon's five-minute idle rule,
  not measured live.
- Nothing pushed; V12 and V13 still to go to Neon before `main` deploys.

### Steps 31 to 33 · Live

On 2026-10-19 Rick answered the session's opening summary with "those steps
are fine go ahead". Neon first, then `main`, as the notes above asked.

| Place | What |
| --- | --- |
| Neon `booklife` | V12 `characters outside stories` and V13 `story delete keeps cast` applied 2026-10-19 at 17:55 UTC from the `flyway/flyway:11` image (the runner rebuilt in the session scratchpad from 23c's recipe; Docker Desktop was not running and was started for it); `info` before: 1 to 11 Success, 12 and 13 Pending; `migrate` 0.8 s; `validate` 13 validated |
| `main` | `dev` merged from Rick's PC with git (`21da2ce`, no pull request) and pushed at 18:01 UTC; `dev` itself unchanged |
| Render | redeployed within two minutes: the cheap `/api/health` answers `"database": {"status": "not asked"}` (step 33's code), `?database=true` says `schemaVersion` 13, `GET /api/characters` answers 401 where the old code answered 404 |
| Vercel | serves `index-BVIURl4O.js`, the same name as a local `vite build` of `main` |

The push needed the GitHub account named: Git Credential Manager on this PC
now holds more than one GitHub account and opens a "Select an account"
window that a session cannot see, so the command hangs.
`git -c credential.username=traveller66` picks Rick's account without it.

**Verified:** Flyway's own output; the live health checks and the
characters route before and after the deploy; the bundle name against a
local build.

**Not verified:** the live Characters page signed in (sketches listed, a
move between stories), which needs Rick's account; Neon's compute hours
after the health-check change, to read around 2026-10-25; CI's result for
the push to `main` (the Actions tab).


### Dependabot's 2026-10-14 Bumps · Merged

Three grouped update branches (minor and patch only, as `dependabot.yml`
asks), each into `dev` after the full check, on 2026-10-19.

| Bump | What | Checked | Landed |
| --- | --- | --- | --- |
| Tools | Prettier 3.9.9 → 3.9.10 | `prettier --check .` unchanged; full `npm run check` of both apps | Rick's merge of PR #21 (`02d1321`), then `main` by PR #24 |
| Backend | Next 16.3.8 → 16.4.0, @types/node 24.19.2, typescript-eslint 8.71.1 | `next build` (Turbopack); full check, 1150 tests, coverage unchanged | Rick's merge of PR #22 (`8e330c1`), then `main` by PR #24 |
| Frontend | @playwright/test 1.64.0, Vite 7.3.7, axe-core 4.14.0, jsdom 30.1.2, @types/node, typescript-eslint | full check, 982 tests, 97.74 / 92.37 / 97.69 / 98.79; Chromium journeys 116 passed, 4 skipped, 2 drag journeys load-bound and green alone | `3e4df4f` on `dev`, after the fix below |

**What axe-core 4.14 found.** Its `button-name` rule no longer takes a
button's name from the `<title>` of the SVG inside it. Three buttons were
named that way, all icon-only Close buttons: the Jot dialog's, the menu
sheet's, the binder drawer's. Only Jot's test caught it; the other two sit
in dialogs no test had opened before running axe. The cause was pinned by
running the same test with axe 4.13 aliased in under the new jsdom, where it
passes. The fix (`b52905e`, before the merge, so the merge stays a pure
bump): `aria-label` on the button, the icon decorative, the rule written
into `Icon.tsx`'s doc comment; an axe check with the menu sheet open and
with the binder open as a drawer. The drawer check leaves `landmark-unique`
out: jsdom has no layout, so the rail's panel and the drawer are both "in
view" there, two navigation landmarks named alike, while the stylesheet
shows one or the other (`.panel` is `display: none` under 60rem, the opener
above it) and the phone journey asserts it.

axe 4.14 also enables `label-content-name-mismatch`, whose icon-ligature
check draws on a canvas; jsdom has none and logged "not implemented" 46
times per run. `src/test/setup.ts` now answers `getContext()` with null
quietly, which is what jsdom returned anyway.

**Verified / not verified:** the session note,
`chat-history/2026-10-19-dependabot-bumps.md`. Not run: Firefox and WebKit
in Docker (no journey changed; `tools/browsers/run.mjs` reads the Playwright
version from the installed package, and `v1.64.0-noble` exists). Noted for
later: npm warns that ESLint 9 is no longer supported; ESLint 10 is a major,
one at a time, by hand.

**Afterwards, the same evening:** Dependabot ran again (21:17 UTC); Rick
merged its fresh backend group as PR #25 (Next 16.4.2, React 19.3.1, Zod
4.6.7, Vitest and coverage 5.0.5, typescript-eslint 8.71.2) into `dev`, and
it closed PR #23 for a twelve-update frontend group (React 19.3.1,
@axe-core/playwright 4.14, Playwright 1.64.1 and the rest), the next bump to
take. The checkout merged his `dev` in (`290b551`); the backend's build and
check on that tip: green (`next build` on 16.4.2, 1150 tests in 109 files, coverage 99.95 / 99.35 / 100 / 100, unchanged).

### Dependabot's Nine Frontend Updates · Checked

Dependabot's twelve-update frontend group (PR #26) could not follow the push
of `dev` that carried six of its twelve: three minutes after the push it
closed #26 and opened PR #28 from a new branch (`frontend-bd3c3ca83d`) cut
from the new tip, with the other nine (React and react-dom 19.3.1,
@axe-core/playwright 4.14.0, Playwright 1.64.1, Vitest and its coverage
5.0.5, jsdom 30.1.3, marked 18.1.1, typescript-eslint 8.71.2). Rick merged
it into `dev` on GitHub at 22:26 CDT (`d44494a`), with PR #27 (`dev` into
`main`, `6c78a95`) in the same minute, so the check ran on his tip rather
than before a merge here.

| Check | Result |
| --- | --- |
| `npm ci`, `playwright install chromium` | 378 packages, no vulnerabilities; Chromium 156 serves 1.64.1 as it did 1.64.0 |
| Typecheck, lint | green |
| Unit tests, full width (27 workers, 4.7 GB of 16 GB free) | 3 then 4 fetch-then-render tests past Testing Library's 1 s wait; the same with Vitest 5.0.3, React 19.3.0 and jsdom 30.1.2 put back, so the machine, not the bump |
| Unit tests, `--maxWorkers=8` | 982 in 86 files, coverage 97.74 / 92.33 / 97.69 / 98.79, no test over 1 s |
| Chromium journeys, 14 workers | 80 of 122 lost to timeouts and dead browser contexts in 18 minutes, no accessibility violation reported |
| Chromium journeys, 4 workers, same build | 118 passed, 4 skipped by design, 3.0 minutes; both drag journeys and every axe 4.14 check among them |

No file of the app or its tests changed. React 19.3.1's one change is the
Server Components transport, which BookLife does not use; Vitest 5.0.4 and
5.0.5 are fixes with nothing on pools or timeouts. Whether the tests should
get more room on this PC (`asyncUtilTimeout`, a `maxWorkers`) is Rick's
call; the decision log has the way a load-bound failure is judged. Not run:
Firefox and WebKit in Docker (no journey changed). The session note:
`chat-history/2026-10-19-nine-frontend-updates-checked.md`.

### A Setup Guide for a Second Person

Written 2026-10-20 at Rick's request, after the same guide was written for
SpaceLife the same day: `brain/docs/setup-guide.md`, also the Claude doc
"BookLife Setup Guide". Twelve sections take someone new to terminals from
an empty PC to BookLife running at home with accounts of their own, then
optionally to a copy on the internet on their own Neon, Render and Vercel.
No code changed; the README's guide list and `local-development.md` link
it. The pieces as the guide draws them, and where each runs:

```mermaid
flowchart LR
    subgraph PC["Her computer (sections 3 to 9)"]
        B["Her browser<br/>localhost:5174"] -- "pages" --> F["Frontend<br/>React + Vite, port 5174"]
        F -- "/api" --> K["Backend<br/>Next.js, port 8457"]
        K -- "SQL" --> D["Database<br/>Postgres 17 in Docker, port 5434"]
    end
    subgraph NET["On the internet, only if she does section 10"]
        G["GitHub<br/>her fork of traveller66/booklife-webapp"] -- "deploys" --> V["Vercel<br/>her website"]
        G -- "deploys" --> R["Render<br/>her API"]
        V -- "/api, by the rewrite in vercel.json" --> R
        R -- "SQL" --> N["Neon<br/>her database, migrated with Flyway"]
    end
    B -. "the live site, from any phone" .-> V
```

What a fork must change before hosting: `frontend/vercel.json` (the `/api`
rewrite's Render address) and `frontend/src/test/security.test.ts` (the
test that pins it, two lines). Everything else is a setting in a dashboard,
and the settings file at home has no secret in it at all. Every command and
setting was checked against the file it comes from, and every outside fact
(age rules, Docker's licence, Node's release lines) against the page that
states it, on 2026-10-20; the guide was not followed on a fresh machine.
The session note: `chat-history/2026-10-20-setup-guide.md`.

### More Room for the Unit Tests

`frontend/src/test/setup.ts` now calls `configure({ asyncUtilTimeout: 5000 })`
from `@testing-library/react`: `findBy*` and `waitFor` wait up to five
seconds where they gave up after one. The night before, the full-width run
(Vitest's default of 27 forked jsdom workers) missed three or four
fetch-then-render tests at the one-second wait whenever the PC was short of
memory, a different set each run, on the previous package versions as on
the new; the files passed alone and the suite passed on eight workers. Rick
chose the wait over a worker cap: the cap would slow every run, quiet
machine and CI alike, while the wait costs nothing when things are quick
and five seconds when a test truly fails. Five is the patience the browser
journeys' `expect()` has; Vitest's own test budget stays at fifteen.

**Verified:** `npm run check` at the default worker count while a game
(AION2, about 3 GB) had the PC at 57 percent CPU and 2.4 GB of 16 GB free:
typecheck and lint green, 982 tests in 86 files, coverage
97.74 / 92.33 / 97.69 / 98.79, 91 s with the jsdom environment 59 percent of
it. **Not verified:** how long the once-failing tests actually waited
(Vitest prints single tests only for failing files); the Chromium journeys,
which Playwright times on its own and which did not change. The session
note: `chat-history/2026-10-20-more-room-for-the-unit-tests.md`.

## Step 34 · Export: your work as files you keep

Rick's request (2026-11-01): an overhaul of the export. Any item should
export as a folder of text files with everything in it: one story with its
characters, scenes and the rest, or every story; one character or everyone;
targeted exports, and a dump that saves everything. Until now the only
export was the manuscript download (step 27): one story's prose as one
.txt or .md file.

### What changed

| Path | What |
| --- | --- |
| `backend/src/server/features/export/` | **new feature:** `export.schemas.ts` (a target: `story`, `stories`, `character`, `characters`, `everything`, and for the first and third its id), `export.repository.ts` (one static, parameterised read per table, for the whole account or one story or world, no page limit, each row mapped by the owning feature's own mapper; the goals as the targets and every writing day), `export.service.ts` (reads what the target needs and hangs each piece under its story or world; `bundleStories` and `assembleChapters` are pure), `export.errors.ts`, `README.md` |
| `backend/src/app/api/export/route.ts` | **new:** `GET /api/export?target=…&id=…` → `200 { bundle }`; 400 with issues for a query that is not one of the five; 404 for a story or character that is not this account's |
| `backend/src/server/features/README.md` | the `export` row |
| `frontend/src/lib/export.ts` | **new:** the API function and the bundle's types, mirroring the backend's; `choiceFromSearch` reads `?story=…` or `?character=…` from a link |
| `frontend/src/lib/export-files.ts` | **new, pure:** a bundle as documents (`Doc`: fields, headings, text, lists, a rule) written as plain text (with a byte-order mark) or Markdown (every line escaped as the manuscript download escapes it); the folders of each target; `Folder` keeps every name unique without regard to case; `numbered()` for chapters and scenes; `About This Export` and `booklife.json` in every zip |
| `frontend/src/lib/zip.ts` | **new:** the one call to fflate; every file stamped with the export's own time, so the same export twice is the same bytes |
| `frontend/src/lib/manuscript-file.ts` | `safeFileName(title, fallback)` (title-cased, for stories) and `cleanFileName(text, fallback)` (as typed, for people, places and notes) split out of `manuscriptFileName`, same rules |
| `frontend/src/lib/save-file.ts` | takes bytes as well as text |
| `frontend/src/pages/ExportPage.tsx`, `.module.css` | **new page** at `/export`: reads the shelf, what is put away and everyone; five choices, the story or character to pick from a list, the format; one button; the file named in a status line |
| `frontend/src/content/site.ts` | the `Export` tool (seventh in the menu and on the home page: "Seven tools to start with"), its words (`exports`), the "Keep a Copy" card's words on a story, the profile's link, the roadmap's "Export & Submission Assistant" now linked |
| `frontend/src/router.tsx` | `/export` behind sign-in |
| `frontend/src/pages/editor/OverviewView.tsx` | "Keep a Copy": a card at the foot of the story's overview leading to `/export?story=…` |
| `frontend/src/pages/CharacterPage.tsx` | "Export this character" in the profile's header, leading to `/export?character=…` |
| `frontend/src/test/fake-api.ts` | answers `/api/export` as the service does |
| `frontend/e2e/export.spec.ts` | **new:** two journeys (see Verified); `journeys.spec.ts` counts seven tool cards |
| `frontend/package.json` | `fflate` 0.8.3 (MIT, no dependencies; `brain/references/fflate.md`) |

### How an export is made

```mermaid
flowchart LR
  P["/export<br/>what · which · format"] -->|"GET /api/export?target=…&id=…"| R[route.ts]
  R --> S["export.service<br/>one read per table"]
  S --> DB[("Postgres<br/>at most 12 reads")]
  S -->|"{ bundle }"| F["lib/export-files.ts<br/>documents and folders"]
  F -->|a story, every story,<br/>everyone, everything| Z["lib/zip.ts (fflate)"]
  Z --> D["Title.zip in the downloads"]
  F -->|one character| T["Name.txt or .md"]
  L1["a story's overview:<br/>Keep a Copy"] -.->|"?story=…"| P
  L2["a profile:<br/>Export this character"] -.->|"?character=…"| P
```

Three things the picture settles:

1. **One request, however much there is.** The bundle is read on the
   server, one query per table, so a workshop of a thousand notes costs a
   dozen queries and one round trip to a sleeping Render and Neon, not
   hundreds; and no list is a page that stops at 200.
2. **The files are made on the page.** As the manuscript download does
   (step 27), the browser turns the bundle into files and zips them;
   nothing leaves the site but the one `GET`, and the API stays JSON-only.
3. **Nothing is lost to the formatting.** Every zip carries
   `booklife.json`, the bundle as data with when and for whom it was made,
   so a future BookLife can read an export back whatever the text files
   say.

### What a story's folder holds

```
The Lane in the Mist/
  About This Export.txt            made by, when, for whom, what, and what it holds
  Story.txt                        kind, status, world, length, target, dates, synopsis
  The Lane in the Mist.txt         the book, as the manuscript download makes it
  Manuscript/
    01 The Turning/
      Chapter.txt                  only when the chapter has a summary
      01 The Mist Comes Down.txt   chapter, status, tension, point of view, location, words; summary; goal; * * *; the prose
      02 Scene 2.txt
  Characters/
    Mara Vale.txt                  role, story, the line, the six sketch prompts, traits, backstory, arc, notes, ties, pictures
  Relationships.txt                every tie, both names, the kind, the note
  Beat Sheet.txt                   the acts; under each, the beats filled, with the scene each happens in
  Notes/
    Why the lane is empty.txt      tags, source, story, date, the body
  Pictures.txt                     listed, not included: title, kind, size, who it shows
  World/
    Caer Mist.txt                  description and rules
    Entries/
      Place · The Lane.txt         kind, what it sits within, summary, write-up
  booklife.json
```

Every story becomes `BookLife Stories <day>/`, with the put-away ones under
`Put Away/` and only the worlds a story is set in under `Worlds/`. Everyone
becomes `BookLife Characters <day>/` with `Sketches/` and a folder per
story's cast. The whole workshop becomes `BookLife Export <day>/` with
`Stories/`, `Characters/Sketches/`, `Worlds/`, `Pictures.txt` (the pictures
kept with none) and `Goals.txt` (the targets and every day written). One
character is one file. **Every zip, whatever it is of, also holds
`Notebook/`: the notes tied to no story**, the loose jots, beside the notes
hung under their stories. Rick's rule, 2026-11-01: "any and all jots or
notes exported", so a backup never leaves an idea behind; and, the same
day, pictures stay a list ("dont worry about pictures").

**Security built in with the step**

| Threat | Defence | Tested in |
| --- | --- | --- |
| A target or id that is not one | a strict zod schema: five targets, a UUID or none, no other key; 400 with the issue named | `export.schemas.test.ts`, `export.service.test.ts`, `route.test.ts` |
| Another account's story, character, world or note in an export | every query names the account; a stranger's rows never appear; a story or character of another account is 404 | `export.repository.integration.test.ts` (a stranger's workshop beside the writer's), `route.test.ts` |
| Injection through the filters | numbered parameters only; the hostile strings are stored and read back unchanged | `export.repository.integration.test.ts`, `sql-hygiene.test.ts` |
| A title that is a path (`../../etc/passwd`, `CON`, a direction mark) | names are cleaned (no separators, no reserved names, no direction marks, 100 characters at most) and made unique in their folder; a zip path is built from cleaned parts only, never from input with `/` in it | `manuscript-file.test.ts`, `export-files.test.ts` (no `..` or forbidden character in any path) |
| Prose that reads as Markdown (a heading, a script tag, a link) | every line escaped as the manuscript download escapes it | `export-files.test.ts` |
| A signed-out request | 401 before anything is read | `signed-out.test.ts` walks the route |
| Anything leaving the site | one `GET` to the site's own API; the files are made and saved on the page | `security.test.ts` (fetch in `lib/api.ts` only; every address `/api/…`), the journeys' request watch |

**Verified**

- Backend `npm run check` against the Docker Postgres at V13: 1,197 tests
  (114 files), coverage 99.95 / 99.38 / 100 / 100; the eight repository
  tests against Postgres build a whole workshop for a writer made inside
  the transaction, beside a stranger's, and read the injection strings
  back unchanged.
- Frontend `npm run check`: 1,026 tests (90 files), coverage
  97.66 / 92.29 / 97.6 / 98.72. The story folder is checked file by file
  in both formats; the page's zip is read back with fflate's own unzip.
- Chromium journeys on the production build, phone and desktop:
  `export.spec.ts` (a story from a link becomes `The Lane in the Mist.zip`,
  saved by the browser and unzipped in the test to the six files promised,
  axe clean; a character becomes `Mara Vale.md`) and `journeys.spec.ts`
  (seven tool cards): 22 passed, 2 skipped by design.
- `npm run format:check` clean.

**Not verified**

- The rest of the Chromium suite, Firefox and WebKit; the live site
  (nothing pushed); a zip of pictures' size (pictures are listed, not
  included). No migration: nothing waits on Neon.

## Step 35 · A birthday greeting

Rick's request (2026-11-03, Natahlia's birthday): "a big pop up that says
'happy birthday Natahlia! your parents love you!!!' with screen confetti and
noise", for her only, on 3 November every year, every time she logs in and
every 30 minutes while she is logged in. The plan was presented and Rick
said "Go".

### What changed

| Path | What |
| --- | --- |
| `frontend/src/content/site.ts` | `celebrations`: whose (a SHA-256 of the sign-in email, as hex), the month and day, the heading and the line; `greeting`: the Hooray! button. The list can hold the rest of the family's |
| `frontend/src/lib/celebrations.ts` | **new:** `fingerprint(email)` (WebCrypto SHA-256 of the address trimmed and lower-cased, as sign-in keeps it; null where the browser has no WebCrypto), `celebrationOn(print, now)` (the device's own date), `REPEAT_EVERY` (30 minutes) |
| `frontend/src/lib/confetti.ts` | **new, pure:** `cannons` (two, in the bottom corners, firing up and inwards), `burstSize` (forty pieces a cannon on a phone, up to 140 on a desktop), `fire`, `step` (gravity, air, spin; a piece past the floor is gone), `draw` on a `Paper` (the least a canvas context needs, so a recorder stands in for it) |
| `frontend/src/lib/fanfare.ts` | **new:** `HAPPY_BIRTHDAY` as notes (semitones from A4 and beats), `frequency`, `seconds`, `duration`; `playFanfare(context)` builds the whole thing on the Web Audio API at once: a tenth of a second of noise through a low-pass filter for the pop, then a triangle oscillator a note with a quick rise and a soft fall, through one master gain; returns a stop |
| `frontend/src/components/BirthdayGreeting.tsx`, `.module.css` | **new:** in the shell. Looks up the signed-in account at sign-in and every half hour; each showing is a fresh full-screen `<dialog>` (transparent, the card in the middle, the canvas behind it covering the window) with a volley from both cannons at once and a smaller one every second and a half; the sound now, or at the first click or key when the browser holds it back; signing out ends it |
| `frontend/src/components/AppShell.tsx` | holds it, beside the menu sheet |
| `frontend/src/content/headings.test.ts` | the heading is held to title case with the rest |
| `frontend/e2e/helpers.ts` | `answerAccount(page, name, email)` |
| `frontend/e2e/birthday.spec.ts` | **new:** two journeys, the clock faked (see Verified) |
| `brain/references/happy-birthday.md` | the melody's standing: public domain |

### How the greeting decides

```mermaid
flowchart LR
  S["signed in<br/>(signing in, or arriving signed in)"] --> F["SHA-256 of the account’s email,<br/>in the browser"]
  F --> L{"in content/site.ts’s list,<br/>for today by the device’s clock?"}
  L -->|no| Q["nothing"]
  L -->|yes| C["the card over everything<br/>Hooray! closes it"]
  C --> K["lib/confetti.ts on a canvas:<br/>two cannons, a volley every 1.5 s"]
  C --> T["lib/fanfare.ts:<br/>the pop, then Happy Birthday"]
  C -.->|"every 30 minutes<br/>while signed in"| L
  O["sign out"] --> Q
```

Four things the picture settles:

1. **Whose, without the address.** The site's JavaScript is public on
   Vercel, so the content carries a fingerprint of Natahlia's email, not
   the email. The page hashes whoever is signed in and compares; a test
   holds the list to never containing an `@`.
2. **When, by her own clock.** The day is read from the device's date
   (`getMonth`, `getDate`), the same today the goals count. Signing in on
   the day shows it at once; a tab left open overnight into the 3rd meets
   it at the next half-hour look; after midnight the looks find nothing.
3. **Nothing fetched, nothing inline.** The confetti is drawn by script on
   a canvas sized by attributes; the sound is made by oscillators; the card
   is a CSS module. The journey runs under the live site's policy and would
   fail on a refusal.
4. **Sound the browser allows.** A browser plays Web Audio only once the
   person has clicked or typed on the page. After signing in they have, so
   it plays at once; arriving signed in, the first click or key starts it,
   the Hooray button included, and the listeners are let go after one.

### Security built in with the step

| Threat | Defence | Tested in |
| --- | --- | --- |
| A family member's address in the public JavaScript | the content holds a SHA-256 fingerprint; the page hashes the signed-in email and compares; the list never contains `@` | `celebrations.test.ts` |
| A greeting for the wrong person or day | the fingerprint and the device's date both must match; signed out it goes and does not come back; anyone else's account never matches | `BirthdayGreeting.test.tsx`, `birthday.spec.ts` |
| Something the site's policy refuses (an inline style, a worker from a blob, a file from elsewhere) | no library: the canvas is drawn by script, the sound is synthesised, the styles are a module | `birthday.spec.ts` under `underLivePolicy` |
| Sound forced on the browser | `resume()` is asked only inside the first click or key, once; a refusal leaves the party quiet | `BirthdayGreeting.test.tsx` |
| A hash the browser cannot make (plain http off localhost) | `fingerprint` answers null and no one is greeted; nothing throws | `celebrations.test.ts`, `BirthdayGreeting.test.tsx` |

**Verified**

- Frontend `npm run check`: typecheck, lint, 1,080 tests in 94 files,
  coverage 97.74 / 92.39 / 97.52 / 98.77 (`src/lib` 99.59 / 97.4 / 100 /
  99.57, `src/components` 98.28 / 93.23 / 97.73 / 99.14), no React
  warning. The new: `celebrations.test.ts` (the published SHA-256 vector
  for "abc", trimming and lower-casing, null without WebCrypto, the day by
  the device's date, the site's own list with no `@` in it),
  `confetti.test.ts` (the cannons, a deterministic volley for a fixed
  random, gravity and air, the floor, a steady fall, the drawing
  recorded), `fanfare.test.ts` (the notes' count and beats, the pop's
  buffer and filter, one oscillator a note each starting where the last
  stopped, the envelope, a rest, the master gain, the stop),
  `BirthdayGreeting.test.tsx` (seventeen: the card and Hooray!, the
  fanfare at once or at the first click or key and only once, quiet without
  Web Audio, no one else, no other day, signed out, back after thirty
  minutes and not at twenty-nine, gone after midnight, sign-out ends it,
  the speakers let go, the canvas sized and drawn, a volley at 1.5 s with
  frames clamped at 50 ms, the loop cancelled on close, reduced motion, no
  canvas context, axe clean), the headings test over the new heading.
- Chromium journeys on the production build, phone and desktop:
  `birthday.spec.ts` (the card for Natahlia's address on 3 November under
  the live policy, the canvas the window's size, axe clean, Hooray! closes
  it, back after thirty minutes and not at twenty-nine; no card for Rick,
  nor for her on the 4th) with `journeys.spec.ts` and `auth.spec.ts`:
  32 passed, 3 skipped by design, 1 failed, the failure the journey's own
  (on a phone Sign out is in the menu sheet; it now waits for Jot) and 4 of
  4 on the rerun. The rest of the suite was not run.
- By hand, in the browser pane: a backend on 8457 against a throwaway
  database (`booklife_smoke`, migrated to V13, dropped after) and a
  frontend on 5175; the set-up form registered a test Natahlia with her
  address, and on arriving at the shelf, today being 3 November, the card
  came up with the words and confetti falling across the screen, with no
  console error; Hooray! closed it; the home page, arrived at signed in,
  showed it again. Rick's own servers and database were not touched.

**Not verified**

- The sound by ear: the browser pane has no speakers a session can hear.
  The graph is proved by `fanfare.test.ts`, the journey builds it under
  the live policy with no error, and the autoplay rule is held by the
  component test; whether the pop and the tune sound right is for Rick.
- The half-hour return against a real clock (the tests fake it), the
  overnight case, Firefox and WebKit, a real phone; the live site by hand (deployed on 2026-11-03 on Rick's "deploy it", `0750200` on `main`; Vercel serves `index-Cbnd2QSQ.js` within a few minutes, the same bundle the local build made, with the fingerprint in it and no address).
