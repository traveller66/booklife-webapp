# Local development

How to run BookLife on your own computer: the website, the API and the
database. All commands are for **PowerShell on Windows**, run from the repo
folder (`C:\workspace\booklife-webapp`) unless it says otherwise.

Starting from nothing on a new PC, with accounts of your own?
[setup-guide.md](setup-guide.md) is the long version, written for a second
person running their own fork.

---

## What you're running

BookLife is three separate programs that work together:

| Piece | Folder | What it is | Address while running |
| --- | --- | --- | --- |
| **Frontend** | `frontend/` | The website you look at, built with React. Vite is the dev tool that serves it and reloads the page the moment you save a file. | http://localhost:5174 |
| **Backend** | `backend/` | The API server, built with Next.js. It talks to the database and will hold the writing tools' logic. In phase 1 it has a health check. | http://localhost:8457 |
| **Database** | `docker-compose.yml` | PostgreSQL, where data is stored. It runs inside **Docker**, so you don't install Postgres itself. | `localhost:5434` |

**Docker** runs programs in isolated "containers": ready-made mini-computers
that come with everything a program needs. `docker-compose.yml` describes two
containers:

- **db** is Postgres itself, which keeps running.
- **flyway** applies database migrations once, then stops. See
  [database-migrations.md](database-migrations.md).

**Ports** are the numbers after `localhost:`. Each running program listens on
its own port, so they don't collide. BookLife's are one above SpaceLife's
(5174, 8457, 5434) so both projects can run at the same time, and 5434 also
avoids the Windows-installed PostgreSQL on 5432.

> **Phase 1 note:** the website doesn't call the backend yet. You can work on
> the site with only the frontend running. Start the backend and database
> when you want to check that the API side works.

---

## One-time setup

### 1. Prerequisites

You need Node.js 20.19 or newer (24 LTS is what CI uses), Git and Docker
Desktop installed. No Java: Flyway brings its own inside its container.
Check them in a new PowerShell window:

```powershell
node -v            # v20.19 or newer
git --version
docker --version
docker compose version
```

If PowerShell says **"running scripts is disabled on this system"** when you
run `npm`, allow locally created scripts for your user account (a one-time
change):

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

### 2. Install the project's packages

```powershell
npm install        # the root: Prettier and the image tool
npm run setup      # frontend/ and backend/
```

This downloads each folder's dependencies into its `node_modules/` (git
ignores these) and uses the committed `package-lock.json` files, which pin
exact versions so your computer, GitHub's checks and Vercel all build the
same thing. **Commit the lock files** whenever they change.

### 3. Create the backend's settings file

```powershell
Copy-Item backend\.env.example backend\.env.local
```

Then open `backend\.env.local` and set the one value phase 1 needs:

```
DATABASE_URL=postgresql://booklife:booklife_local@localhost:5434/booklife
```

`.env.local` is git-ignored. It's where real secrets will go later. The
`.env.example` file stays blank on purpose.

### 4. Start the database

Open **Docker Desktop** first and wait until it says it's running. Then:

```powershell
npm run db:up
```

The first run downloads the Postgres and Flyway images, which takes a
minute. To check that the migrations ran:

```powershell
npm run db:logs
# look for: Successfully applied 1 migration to schema "public", now at version v1
```

---

## Everyday workflow

1. **Start Docker Desktop** (the database needs it).
2. **Start the database:** `npm run db:up`. If it's already running, nothing
   happens.
3. **Terminal 1, the backend:** `npm run dev:backend`
4. **Terminal 2, the frontend:** `npm run dev:frontend`
5. Open **http://localhost:5174**. Since step 23 the tools ask you to sign
   in. The very first time, **Sign in** offers "Make This Workshop Yours":
   the account you make there claims the local workshop and every story
   already in it, and becomes the owner. Family members join with an invite
   link from the **Family** page.

In VS Code, the split-terminal button runs both side by side. Each dev
server keeps running and reloads when you save a file. Press **Ctrl+C** in a
terminal to stop it.

### Is everything healthy?

Open http://localhost:8457/api/health?database=true. You should see:

```json
{
  "status": "ok",
  "service": "booklife-backend",
  "checks": { "database": { "status": "up", "latencyMs": 3, "schemaVersion": "13" } }
}
```

- `"schemaVersion": "13"` means Flyway applied every migration in `backend/db/migration`, V1 to V13.
- Without `?database=true` the health check answers `ok` without touching the
  database (`"database": { "status": "not asked" }`): that is what the host
  probes every few seconds, and a probe that queried Postgres kept the hosted
  database from ever sleeping (step 33).
- `"status": "degraded"` with HTTP 503 means the backend can't reach the
  database. The `error` field says why: usually Docker isn't running, or
  `backend/.env.local` is missing.

### Before you commit

```powershell
npm run check     # typecheck, lint and tests with coverage, frontend and backend
npm run format    # Prettier, whole repo
npm run build     # optional: full production builds
```

`check` fails if coverage drops under 85% in either app, if the linter has
so much as a warning, or if a test fails. GitHub runs the same checks on
every push (see [github-actions-vercel.md](github-actions-vercel.md)), so
catching problems here saves a round-trip.

### Running the database tests

The backend has two kinds of test. Unit tests need nothing and always run.
**Integration tests** need a real Postgres and run only when you point them
at one; otherwise they are skipped. With the Docker database up:

```powershell
cd backend
$env:TEST_DATABASE_URL = "postgresql://booklife:booklife_local@localhost:5434/booklife"
npx vitest run
cd ..
```

They run inside transactions that are rolled back, so the database is left
as it was found.

### Stopping

- Dev servers: **Ctrl+C** in their terminals.
- Database: `npm run db:down`. Your data is kept for next time.
- Delete all local data and start fresh: `docker compose down -v`, then
  `npm run db:up`. **This erases the local database.**

---

## Handy commands

All of these run from the repo root.

| Command | What it does |
| --- | --- |
| `npm run setup` | Install frontend and backend packages |
| `npm run dev:frontend` | Website at http://localhost:5174 |
| `npm run dev:backend` | API at http://localhost:8457 |
| `npm run check` | Typecheck, lint and test both apps, with coverage |
| `npm run format` | Format every file with Prettier (`format:check` only reports) |
| `npm run build` | Production build of both apps |
| `npm run images` | Shrink the photo originals into `frontend/public/forest/` (only after replacing an original) |
| `npm run db:up` | Start Postgres and apply pending migrations |
| `npm run db:migrate` | Apply pending migrations again (after adding a `V2__...sql`) |
| `npm run db:info` | List migrations and whether each has been applied |
| `npm run db:logs` | Show what Flyway did last time |
| `npm run db:psql` | Open a SQL prompt in the local database (`\dt` lists tables, `\q` quits) |
| `npm run db:down` | Stop the database, keeping the data |

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `error during connect ... dockerDesktopLinuxEngine` or "Cannot connect to the Docker daemon" | Docker Desktop isn't running. Start it and wait for the green "Engine running" status. |
| `port is already allocated` for 5434 | Something else is using 5434. Create a file named `.env` in the repo root containing `POSTGRES_PORT=5435`, run `npm run db:up` again, and change `5434` to `5435` in `backend/.env.local`. |
| `Port 5174 is in use` or `8457 is in use` | An old dev server is still running. Close that terminal, or restart VS Code. |
| Health check says `Backend settings are missing or invalid` | `backend/.env.local` is missing or `DATABASE_URL` is blank. Redo step 3 above, then restart the backend. |
| Flyway log says `Validate failed: Migration checksum mismatch` | An already-applied migration file was edited. Undo the edit and put the change in a new `V2__...sql` file. See [database-migrations.md](database-migrations.md). |
| `npm run check` fails with `ERROR: Coverage for lines (84%) does not meet global threshold (85%)` | New code without tests. Write the tests; don't lower the number. |
| `npm` commands fail with "running scripts is disabled" | See the `Set-ExecutionPolicy` fix in step 1. |
| Git warns about "dubious ownership" | Run `git config --global --add safe.directory C:/workspace/booklife-webapp` once. |
