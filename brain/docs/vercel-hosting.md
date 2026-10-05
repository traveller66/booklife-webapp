# Hosting the website on Vercel

What Vercel is, why it hosts only the website part of BookLife, how to set
up the project step by step, and how to add your own domain later.

**Status (2026-10-03):** live at https://booklife-webapp.vercel.app. Rick
imported the repo (Root Directory `frontend`, the detected Vite settings, no
environment variables) and the first deploy of `main` went straight up.
Branch addresses such as `booklife-webapp-git-main-….vercel.app` sit behind
Vercel's own sign-in by default ("Deployment Protection"); the production
address is the public one.

---

## What is Vercel?

**Vercel** is a hosting service for websites. You connect it to your GitHub
repository, and every time you push code it:

1. **Builds** the site (runs `npm run build` in `frontend/`, which produces
   plain HTML, CSS, JavaScript, font and image files in `frontend/dist/`).
2. **Deploys** those files to its **CDN**, a network of servers around the
   world, so the site loads fast wherever you are.
3. Gives each deploy its own web address, and points your main address at
   the newest build of `main`.

### The free Hobby plan

See [../references/free-tier-limits.md](../references/free-tier-limits.md).
In short: free for personal, **non-commercial** projects, with far more
bandwidth than a writer's workshop uses. Donations to cover costs are
allowed; ads or selling anything would need the Pro plan (about $20 a month).

## Why only the frontend?

The website is **static**: after the build, it's just files. Serving files
is what Vercel does best, and it's free.

The backend is different. It's a server that holds the database connection
and, later, the writer's own text. Vercel *can* run Next.js, but as
short-lived "serverless functions" that start per request. That would work
for BookLife's API, but a host built for a long-running Node server keeps
the backend one thing on one machine with one set of settings, which is
simpler to reason about and to secure. See
[backend-hosting-options.md](backend-hosting-options.md).

---

## Setting up the project (step by step)

The code is already on GitHub (`traveller66/booklife-webapp`).

1. **Create a Vercel account.** Go to https://vercel.com/signup, choose
   **Hobby**, and sign up with **Continue with GitHub**. This links the two
   accounts.
2. **Import the repository.** In the Vercel dashboard, click **Add New… →
   Project**. Find `booklife-webapp` in the list. If it isn't there, click
   **Adjust GitHub App Permissions** and give Vercel access to that repo.
   Click **Import**.
3. **Set the Root Directory to `frontend`.** This is the important step.
   Next to *Root Directory*, click **Edit** and choose `frontend`. Vercel
   will then treat that folder as the project and ignore `backend/` and
   `brain/`.
4. **Check the detected settings.** Vercel should detect **Vite**
   automatically:
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Install Command: `npm install`

   Leave these as they are.
5. **Environment variables:** none are needed in phase 1. Remember that
   `VITE_` values are public.
6. Click **Deploy**. After a minute you'll get an address like
   `https://booklife-webapp.vercel.app`. That's your live site.

### What happens from now on (Git integration)

- **Push to `main`** → a new **production** deploy of your main address.
- **Push any other branch, or open a pull request** → a **preview** deploy
  with its own temporary address, so you can check changes before merging.
  Vercel posts the link on the pull request.
- **Failed build** → the previous version stays live. Nothing breaks.

This is Vercel's built-in **Git integration**. The alternative, deploying
from GitHub Actions only after CI passes, is already in the repo and off by
default; [github-actions-vercel.md](github-actions-vercel.md) explains when
to switch and how.

### Optional: skip deploys when only docs or backend changed

Every push to `main` triggers a frontend build, even when you only changed
`brain/` or `backend/`. That's harmless: builds are quick and free. To skip
them, go to Project → **Settings → Build and Deployment**, find the
**Ignored Build Step** option, and use the command
`git diff --quiet HEAD^ HEAD -- .` so a build only runs when something in
`frontend/` changed.

### What `frontend/vercel.json` does

| Setting | Why |
| --- | --- |
| `rewrites` → `/index.html` | Pages like `/stories` exist only inside the React app, not as files. Without this rule, refreshing `/stories` on Vercel would show a 404. The rewrite sends every unknown path to `index.html`, and React Router shows the right page. |
| `Content-Security-Policy` | The browser may load scripts, styles, fonts and images from this site only, and nothing may frame it. A test in `frontend/src/test/security.test.ts` asserts every directive. |
| `Strict-Transport-Security` | Browsers remember to use HTTPS for two years. |
| the other headers | No content sniffing, no framing, a tight referrer policy, camera/microphone/location/payment switched off, same-origin opener policy. |

Since 2026-10-04 one more rewrite sits **before** the catch-all:
`/api/:path*` → `https://booklife-api.onrender.com/api/:path*`. The site then talks to its own
origin and the CSP's `connect-src 'self'` still holds.

### Node.js version

`frontend/package.json` says `"engines": { "node": ">=20.19" }`. Vercel
reads this and builds with a matching Node version. The repo's `.nvmrc`
pins **24** for GitHub checks.

---

## Adding a custom domain later

> **This costs money:** a domain name costs about $10–15 a year from a
> registrar (Cloudflare Registrar, Namecheap, Porkbun, ...). Vercel doesn't
> charge to *connect* a domain. Until you buy one, the free `*.vercel.app`
> address works fine.

1. Buy a domain, e.g. `booklife.example`.
2. In Vercel: Project → **Settings → Domains → Add**, and enter it. Add both
   `booklife.example` and `www.booklife.example`, and redirect one to the
   other when Vercel asks.
3. Vercel shows the **DNS records** to create, usually an `A` record for the
   bare domain and a `CNAME` for `www`. Copy **exactly** what Vercel shows
   into your registrar's DNS settings.
4. Wait for the check mark in Vercel, from a few minutes to a few hours.
   HTTPS certificates are issued automatically.
5. Update the places that know your address: the backend's
   `CORS_ALLOWED_ORIGINS` (add `https://booklife.example`). See
   [backend-hosting-options.md](backend-hosting-options.md).
