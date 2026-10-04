# GitHub Actions, CI/CD and deploying to Vercel

What CI/CD and GitHub Actions are, what this repo's workflows do, how
deploys reach Vercel, and how to switch from Vercel's own Git integration
to deploying from GitHub Actions (including creating the required secrets).

---

## What is CI/CD?

- **CI, continuous integration:** every time code is pushed, a robot checks
  it automatically. Does it compile, pass the linter, pass the tests with
  enough coverage, build, do the database migrations apply, are the
  dependencies free of known holes, did a secret slip into a file? Problems
  are caught minutes after the push, not weeks later.
- **CD, continuous deployment:** when checked code lands on `main`, it goes
  live automatically, with no manual upload step.

## What is GitHub Actions?

**GitHub Actions** is GitHub's built-in robot. You describe what it should
do in YAML files under `.github/workflows/`. Vocabulary:

| Term | Meaning |
| --- | --- |
| **Workflow** | One YAML file, e.g. `ci.yml`. It starts on a **trigger** such as "a push to main" or "a pull request opened". |
| **Job** | A group of steps that runs on its own fresh virtual machine (a **runner**). Jobs in a workflow run in parallel by default. |
| **Step** | One command (`npm ci`) or a ready-made **action** (`actions/checkout` downloads your code). |
| **Service** | A container started beside the job, such as a Postgres for the tests to use. |
| **Secret** | An encrypted value (like an API token) stored in the repo's settings. Workflows can use it, but it's never shown in logs or code. |
| **Variable** | A plain, visible setting stored in the repo's settings, for switches like "deploy from Actions: yes/no". |

**Cost:** see [../references/free-tier-limits.md](../references/free-tier-limits.md).
Private repos on a free account get 2,000 minutes a month; BookLife's CI
uses about 10–15 per push.

---

## What this repo does

| | Who does it | Where it's configured |
| --- | --- | --- |
| **CI: checking** | GitHub Actions | `.github/workflows/ci.yml` |
| **CD: deploying the website** | Vercel's Git integration (default) | Vercel dashboard (see [vercel-hosting.md](vercel-hosting.md)) |
| **CD from Actions instead** | GitHub Actions, when switched on | `.github/workflows/deploy-frontend.yml` |
| **Dependency updates** | Dependabot | `.github/dependabot.yml` |

### `ci.yml`, in plain words

It runs on every push to `dev` and `main` and on every pull request, as six
parallel jobs:

1. **Format:** `prettier --check` over the whole repo.
2. **Frontend:** installs exact package versions (`npm ci` uses
   `package-lock.json`), then runs the typecheck, the linter (warnings
   fail), the tests with the 85% coverage floor, and the production build
   (what Vercel runs).
3. **Backend:** starts a fresh Postgres 17 beside the job, applies every
   migration to it with Flyway, then runs the build, the typecheck, the
   linter and **all** the tests, including the schema and health tests that
   need a real database.
4. **Database:** the same `docker-compose.yml` as local, with Flyway's
   naming validation on, so a misnamed file (`V2_add.sql`, one underscore)
   fails here instead of being silently skipped.
5. **Dependencies:** `npm audit` at high severity in both apps. A package
   with a known serious vulnerability fails the run.
6. **Secrets and code scanning:** gitleaks scans every commit for leaked
   keys and passwords; Semgrep runs its open-source rule packs for
   TypeScript, React, Node and secrets over the source.

If you push again before a run finishes, the older run is cancelled, which
saves minutes. Changes that only touch `brain/` or `*.md` files don't
trigger it at all. Results show as ✅/❌ next to each commit on GitHub and on
pull requests.

> The workflow needs the three `package-lock.json` files (root, frontend,
> backend) to be committed. They are.

### How the website gets deployed: Vercel's Git integration

Once the repo is imported into Vercel (see
[vercel-hosting.md](vercel-hosting.md)), Vercel installs a small GitHub app
on it. From then on:

- a push to `main` → Vercel builds `frontend/` and deploys it to production
- a push to any other branch or pull request → a **preview** deploy with
  its own address

No secrets or YAML are involved. Vercel does it on its own servers.

**The trade-off:** Vercel doesn't wait for GitHub's checks. If you push
broken code to `main`, Vercel still tries to build it. If the build fails,
the previous version stays live, so the site doesn't break. But code that
*builds* while failing tests would still deploy. The habit that covers it:
**work on `dev`, let CI go green, then merge to `main`.**

---

## When to deploy from GitHub Actions instead

| Choose **Vercel Git integration** (default) when... | Choose **GitHub Actions deploy** when... |
| --- | --- |
| You want the simplest setup, with no tokens to manage | You want production deploys to happen **only after** CI passes |
| Automatic preview addresses for branches and PRs are useful | You need several steps in order, e.g. run migrations, deploy the backend, then deploy the frontend |
| You're the only developer | Several people push to `main` |
| | You want all deploy logic visible and versioned in the repo |

A reasonable path is to stay on Git integration now and switch once the
backend is deployed and you want "migrate → backend → frontend" to happen as
one ordered pipeline.

### How the switch works here

`deploy-frontend.yml` is already in the repo. It runs on every push to
`main` that touches `frontend/`, but its deploy job only runs when the
repository **variable** `DEPLOY_FRONTEND_FROM_ACTIONS` is `true`. Until
then the workflow just reports "skipped", so nothing fails for want of
secrets. Switching is three settings, no YAML.

**1. Create the three secrets**

| Secret | What it is | Where to get it |
| --- | --- | --- |
| `VERCEL_TOKEN` | A password-like key that lets GitHub act on your Vercel account | vercel.com → avatar → **Account Settings → Tokens → Create**. Give it a name ("github-actions-booklife") and an expiry, and copy it immediately: it's shown only once. |
| `VERCEL_ORG_ID` | Your Vercel account/team ID | Run `npx vercel link` in `frontend/` (log in when asked, choose the existing project). It creates `frontend/.vercel/project.json`; copy `orgId` from it. |
| `VERCEL_PROJECT_ID` | The ID of the BookLife project | Same file: copy `projectId`. It's also under Project → Settings → General. |

`.vercel/` is git-ignored, so those IDs never get committed. The token is
the only real secret. Never paste it into a file or a chat.

**2. Add them to GitHub**

GitHub repo → **Settings → Secrets and variables → Actions**:

- On the **Secrets** tab, **New repository secret** for each of the three,
  with exactly those names.
- On the **Variables** tab, **New repository variable**:
  `DEPLOY_FRONTEND_FROM_ACTIONS` = `true`.

**3. Stop Vercel deploying on its own** (otherwise every push deploys
twice). Add this to `frontend/vercel.json`:

```json
"git": { "deploymentEnabled": false }
```

**4. Push to `main`** and watch the **Actions** tab. The deploy job waits
for the check job, then runs `vercel pull` (downloads the project's
settings, including Root Directory = `frontend`), `vercel build` (builds on
GitHub's machine) and `vercel deploy --prebuilt --prod` (uploads the
finished build). When it's green, the site is live.

To switch back, set the variable to `false` and remove the `"git"` line from
`vercel.json`.

### If the token leaks

Delete it in Vercel's Account Settings → Tokens (it stops working
immediately), create a new one, and update the GitHub secret.

---

## Dependabot

`.github/dependabot.yml` asks GitHub to open a pull request when a package
in the root, `frontend/` or `backend/` has a newer version, or when one of
the actions used by the workflows does, grouped weekly so Monday brings one
PR per folder rather than ten. Security updates arrive as soon as an
advisory is published. Each PR runs the full CI, so merging one is safe
when it's green.

Two things learned from its first PRs (2026-10-04):

- **Every PR targets `dev`** (`target-branch: dev`). Without it Dependabot
  opens PRs against the default branch, `main`, which is the release branch;
  the one PR merged that way had to be merged back into `dev` by hand.
- **The gitleaks step is skipped on Dependabot's own PRs.** GitHub gives
  runs that Dependabot triggers a read-only token whatever `permissions:`
  asks, and that token cannot list the PR's commits, so gitleaks failed
  every such run with a 403 ("Resource not accessible by integration").
  Every push to `dev` and `main` still scans the whole history, so a merged
  bump is scanned moments later.
