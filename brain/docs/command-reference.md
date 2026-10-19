# Command reference

Every command you need to run BookLife locally and commit work, with one
line on what each does. The repo lives at `C:\workspace\booklife-webapp`
and every command runs from there in **PowerShell**.
[local-development.md](local-development.md) has the full setup and
troubleshooting.

Last updated: 2026-10-03. Also kept as a Claude doc: "BookLife Command
Reference". When one changes, change the other.

---

## 1. Start the local stack

Open Docker Desktop first, then start the database, the backend and the
frontend. Each dev server gets its own terminal and keeps running until you
press Ctrl+C.

| Command | What it does |
| --- | --- |
| `cd C:\workspace\booklife-webapp` | Go to the repo root. All the npm scripts run from here. |
| `npm run db:up` | Starts Postgres on port **5434** and applies pending Flyway migrations. |
| `docker compose ps` | Confirms the database container is up and mapped to port **5434**. |
| `npm run dev:backend` | Starts the Next.js API on port **8457**. |
| `npm run dev:frontend` | Starts the React/Vite site on port **5174**. |
| Open `http://localhost:8457/api/health` | Health check. Expect `ok`. Add `?database=true` to check the database too and see `schemaVersion` `13` (the latest migration). |
| Open `http://localhost:5174` | The site. |
| `npm run db:down` | Stops the database and keeps the data. `docker compose down -v` instead **erases** it for a fresh start. |

Also handy: `npm run db:logs` (what Flyway did last) and `npm run db:psql` (a
SQL prompt in the local database).

## 2. Check and format before committing

| Command | What it does |
| --- | --- |
| `npm run check` | Typecheck, lint (warnings fail) and tests with the 85% coverage floor, both apps. Run this before every commit. |
| `npm run format` | Prettier over the whole repo. `npm run format:check` only reports. |
| `npm run build` | Production builds of both apps, the same ones Vercel and the Node host run. |

**The database tests** (schema and health, in `backend/`) run only when
told where Postgres is; with the Docker database up:

```powershell
cd backend
$env:TEST_DATABASE_URL = "postgresql://booklife:booklife_local@localhost:5434/booklife"
npx vitest run
Remove-Item Env:TEST_DATABASE_URL
cd ..
```

**The browser journeys** run the production build in real browsers, with the
API answered inside the browser (no backend or database needed):

| Command | What it does |
| --- | --- |
| `npm --prefix frontend run e2e` | Chromium: a phone (Pixel 7) and a desktop. About 3 minutes. |
| `npm run e2e:browsers` | Firefox and WebKit (Safari's engine): a desktop each and an iPhone, inside Docker's Linux with Microsoft's Playwright image (3.5 GB, pulled once). With reduced motion: headless, they paint the moving forest at a frame or two a second. The log and any failure's screenshots land in `tools/browsers/out/`. Add `-- --project=iphone -g "beat sheet"` to run a part. Run it alone: six workers filled Docker's memory once. |

## 3. Database

| Command | What it does |
| --- | --- |
| `npm run db:migrate` | Applies any new `backend/db/migration/V*__*.sql`. |
| `npm run db:info` | Lists every migration and whether it has been applied. |
| `npm run db:psql` | SQL prompt. `\dt` lists tables, `\d stories` describes one, `\q` quits. |

## 4. Pictures

| Command | What it does |
| --- | --- |
| `npm run images` | Shrinks the originals in `tools/images/originals/` (git-ignored) into `frontend/public/forest/` and rewrites `frontend/src/content/forest-images.ts`. Only needed after replacing an original. |

## 5. Git workflow

All work happens on `dev`. `main` only gets a merge of `dev` once things are
stable.

| Command | What it does |
| --- | --- |
| `git status` | Lists changed, new and deleted files. `backend/.env.local` must never appear. |
| `git add -A` | Stages everything. |
| `git commit -m "..."` | Commits the staged work with a message. |
| `git push` | Pushes `dev` to GitHub (`traveller66/booklife-webapp`), which runs CI. |

**Promote `dev` to `main` (when stable)**

```powershell
git checkout main
git merge dev
git push
git checkout dev
```

This brings `main` up to date with `dev`, publishes it (which deploys the
website once Vercel is connected), and switches you back to `dev`.

## 6. Gotchas

- **Port 5434, not 5432.** A Windows-installed PostgreSQL owns 5432 and
  SpaceLife's Docker database owns 5433.
- **Secrets stay in `backend/.env.local`.** `.env.example` stays blank.
- **Coverage is a floor, not a target.** If `npm run check` fails on
  coverage, write the missing tests rather than lowering the number in
  `vite.config.ts` or `vitest.config.ts`.
- **Lint warnings fail.** A security-rule warning needs a fix, or a
  one-line disable with the reason written beside it.
