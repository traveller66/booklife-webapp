# Hosting the backend

Why the backend needs a different kind of host than the website, the free
options compared, and what changes when you deploy it.

**Status (2026-10-04):** done. The backend runs on Render as `booklife-api`
(free instance, Ohio, branch `main`, root `backend`, health check
`/api/health`) at `https://booklife-api.onrender.com`, against the Neon
database; the website reaches it through the Vercel rewrite of `/api/*`
(option A below). Build log, step 20.

---

## Why the backend can't just go on Vercel with the website

The **website** is static files, built once and served as-is.

The **backend** is a running program that:

- **holds the database connection** and, later, the writer's own text
- **keeps settings** such as the database password, which must never reach
  the browser
- **rate-limits** callers in memory, which needs one long-lived process
- **may run background work** later, such as counting words or making
  thumbnails of art

Vercel *can* run a Next.js backend, but only as **serverless functions**:
each request starts a short-lived process that stops afterwards. That works
for answering API calls, but memory does not survive between requests (the
rate limiter would reset every time), background work is awkward, and
Vercel's free plan limits scheduled jobs to once a day. A host that keeps
your server running is the better fit.

## What the backend needs from a host

- Runs **Node.js 20.19+** (24 is what CI uses), with a build step
  (`npm run build`) and a start command (`npm start`).
- Lets you set **environment variables** in its dashboard.
- Gives the app a `PORT` to listen on. `next start` reads `PORT`
  automatically (`npm start` passes 8457 for local use; hosts override it).
- Calls a **health-check path** (`/api/health`) to know the app is up. Since
  step 33 that path answers without touching the database, so the probes do
  not keep Neon awake; `/api/health?database=true` is the deep check for people.
- Sends the caller's real address in `X-Forwarded-For`, which the rate
  limiter reads. Every reverse proxy does.

---

## Free options compared

The numbers and their check dates live in
[../references/free-tier-limits.md](../references/free-tier-limits.md).

| Host | Free? | How it runs | Good | Watch out |
| --- | --- | --- | --- | --- |
| **Render** (recommended start) | Yes, no card needed | A real long-running Node server | Simple dashboard; builds from GitHub automatically; health checks built in | Free services **sleep after 15 minutes idle**, and the next request waits about **a minute** while they wake. Render's own free Postgres is deleted after 30 days, so use Neon instead. |
| **Vercel** | Yes (Hobby) | Serverless functions | Same place as the website; no sleeping | No memory between requests, no background jobs. Hobby is non-commercial only. |
| **Railway** | Trial credit, then about $1/month of free usage | Long-running server | Very smooth developer experience | Not enough to stay online all month; realistically about **$5/month**. |
| **Fly.io** | **No free tier for new accounts** | Long-running containers | Powerful, runs close to users | Pay-as-you-go with a card from day one. |
| Oracle Cloud / Google Cloud Run | Free tiers exist | VM / containers | Generous | **Credit card required**, and much more to set up yourself. |

**Recommendation:** backend on **Render (free)** + database on **Neon
(free)** + website on **Vercel (free)**. Everything stays at $0. The one
compromise is Render's wake-up after idle time; the website can show
"Waking up the workshop…" while it waits.

### Where the pictures live

Since step 18 (2026-10-05), in Postgres: `art_assets` describes a picture
and `art_files` holds its bytes (the picture as sharp kept it, and a
thumbnail), on the Docker database locally and on Neon when hosted. No
bucket, no extra account, no extra environment variable on Render. sharp
runs inside the backend on Render's free instance (0.1 CPU, 512 MB), one
picture at a time with its cache off, so a large upload may take a few
seconds there. `storage_key` (`art_files/<id>`) leaves room to move the
bytes to a bucket later; the alternatives weighed (Cloudflare R2, which
asks for a card; Backblaze B2) are in
[../references/free-tier-limits.md](../references/free-tier-limits.md).

---

## Deploying to Render: outline

1. render.com → sign up with GitHub → **New → Web Service** → pick the
   `booklife-webapp` repo.
2. **Root Directory:** `backend`
3. **Build Command:** `npm ci --include=dev && npm run build`. The
   `--include=dev` matters: Render applies `NODE_ENV=production` to the
   build too, and without it `npm ci` skips devDependencies, so TypeScript
   is missing and `next build` fails (SpaceLife found this on its first
   deploy).
4. **Start Command:** `npm start`
5. **Instance Type:** Free
6. **Health Check Path** (under Advanced): `/api/health`
7. **Environment variables:** see the next section.
8. Create it. Your API gets an address like
   `https://booklife-api.onrender.com`.

After that, every push to `main` redeploys the backend automatically.

---

## What changes when the backend is deployed

### 1. Environment variables (set in the host's dashboard, never in git)

| Variable | Local value | Hosted value |
| --- | --- | --- |
| `NODE_ENV` | (unset: development) | `production`. This also hides error details in responses. |
| `DATABASE_URL` | local Docker Postgres | Neon **pooled** connection string with `?sslmode=require` |
| `NODE_VERSION` | (your installed Node) | `24`, matching `.nvmrc` and CI |
| `CORS_ALLOWED_ORIGINS` | blank (defaults to `http://localhost:5174`) | your site's addresses, comma-separated (next section) |
| `RATE_LIMIT_PER_MINUTE` | blank (120) | leave blank, or lower it if the host is being hammered |

### 2. The database URL

Provision Neon and run Flyway against it first (see
[database-migrations.md](database-migrations.md)). Then paste its
**pooled** connection string into `DATABASE_URL`. Order matters: **migrate
first, then deploy** code that needs the new tables.

### 3. CORS: which websites may call the API

Browsers only let a page read an API response when the API says that page's
address is allowed. That list is `CORS_ALLOWED_ORIGINS`. For example:

```
CORS_ALLOWED_ORIGINS=https://booklife-webapp.vercel.app,https://booklife-webapp-*.vercel.app,https://booklife.example
```

- The first entry is your production site.
- The `*` entry matches Vercel **preview** addresses (one hostname label, so
  `evil.com` can't sneak in; the tests in `backend/src/server/http/cors.test.ts`
  prove it).
- The last is your custom domain, once you have one.

### 4. Pointing the website at the API: two ways

**Option A: a Vercel rewrite (recommended).** Add a rule to
`frontend/vercel.json`, **before** the existing catch-all rewrite:

```json
{ "source": "/api/:path*", "destination": "https://booklife-api.onrender.com/api/:path*" }
```

The website then calls `/api/...` on its **own** address, and Vercel quietly
forwards the call to Render. Because the browser only sees one address:

- CORS isn't involved at all.
- The website's Content-Security-Policy (`connect-src 'self'`) needs no
  change.
- Sign-in cookies, when they come, are first-party, which browsers treat
  far better than cookies from a different domain.
- Local development already works the same way: `vite.config.ts` forwards
  `/api` to `localhost:8457`.

One caveat with Render's free plan: the first call after the server has been
asleep can be slow enough to time out through the forwarding. The website's
"out of reach" notice says the workshop may be waking up and tries once
more by itself after eight seconds (`BackendNotice`, since 2026-10-04).

**Option B: call the API's own address.** Set `VITE_API_BASE_URL` in the
Vercel project's environment variables to `https://booklife-api.onrender.com`
and redeploy. This relies on the CORS list above, needs the CSP's
`connect-src` widened to that address, and on cross-site cookies, which
some browsers block. Prefer A.

### Security checklist before going live

- [ ] No secrets in git: `git grep -iE "password|secret|token" -- ':!*.md'` shows only code that handles them, never values.
- [ ] `NODE_ENV=production` is set on the host (the tests prove error details are hidden under it).
- [ ] `CORS_ALLOWED_ORIGINS` lists only your own addresses.
- [ ] The health check answers `ok` from the host's address, and `/api/health?database=true` adds the expected `schemaVersion`.
- [ ] The host's address is in the Vercel rewrite, and the site's `/api/health` answers through it.
- [ ] Rate limiting observed from outside: a burst gets 429s.
