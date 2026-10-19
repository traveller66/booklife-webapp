# Database migrations (Flyway)

How BookLife's database structure is created and changed, and how to move
from the local database to a hosted one later.

---

## What is a schema?

A **schema** is the structure of the database: which tables exist, which
columns each has, what type each column is (text, number, date), and the
rules between them ("every character belongs to a story"). The **data** is
the rows stored in those tables.

## What is a migration?

A **migration** is a small SQL file that changes the schema one step. For
example, "create the first tables" or "add a `word_count` column to
stories". Migrations are numbered and applied in order, like commits for
your database structure:

```
backend/db/migration/
  V1__init.sql                        the first seven tables (applied)
  V2__stories_archived_at.sql         a story can be put away (applied)
  V3__character_relationships.sql     the character relationship map (applied)
  V4__chapters_and_scenes.sql         (future) the Scene & Chapter Organizer
```

Why bother, instead of editing tables by hand?

- **Repeatable:** any empty database (your laptop, GitHub's test run, a
  hosted Neon database) can be brought to exactly the same structure by
  running the files in order.
- **Reviewable:** schema changes are files in git, visible in history like
  any code change.
- **Moving hosts is easy:** point Flyway at the new database's address and
  it builds the same schema there.
- **Testable:** `backend/src/server/db/schema.integration.test.ts` asserts
  every table, constraint and index against a real Postgres. It caught a
  real bug in V1 before V1 was committed.

## What is Flyway?

**Flyway** is the tool that runs migrations. Each time it runs, it:

1. Looks in `backend/db/migration/` for files named `V<number>__<description>.sql`.
2. Checks the `flyway_schema_history` table (Flyway creates it) to see which
   versions this database already has.
3. Runs only the new ones, oldest first, and records each one in that table
   with a checksum (a fingerprint of the file's contents).

Flyway is a Java program, but you don't need Java installed. BookLife runs
Flyway's official **Docker image**, which includes its own Java.

---

## How it's wired up here

- `docker-compose.yml` defines a `flyway` service. It waits for Postgres to
  be healthy, runs `migrate`, then exits.
- `npm run db:up` starts Postgres, and Flyway then runs automatically.
- `npm run db:migrate` runs Flyway again, for example after you add a new
  file.
- `npm run db:info` lists every migration and whether it's been applied.
- GitHub checks (`.github/workflows/ci.yml`) apply every migration to a
  brand new Postgres on every push, and run the schema tests against it. A
  broken migration fails there before it can reach a real database.
- The backend's deep health check (`/api/health?database=true`) reports the
  latest applied version as `schemaVersion`.

## The rules

1. **Naming:** `V` + version + **two** underscores + description + `.sql`.
   `V2__chapters.sql` works; `V2_chapters.sql` (one underscore) is silently
   ignored by Flyway, which is why CI runs it with naming validation on.
2. **Never edit a migration after it has run anywhere.** Flyway compares
   checksums. If an applied file changes, it refuses to continue ("checksum
   mismatch"). To change something, write a new migration: made a column
   the wrong type in V2? Fix it in V3. (The one exception was V1 itself,
   corrected before it was committed or applied anywhere but a local Docker
   database that was then rebuilt.)
3. **Never create or alter tables from application code.** The backend only
   reads and writes rows. Flyway owns the structure.
4. **Keep each migration small and focused.** One feature's tables per file
   is easy to review and to reason about.
5. **Every table carries `account_id`**, and links between tables carry it
   too. See the shape of V1 in
   [../architecture/build-log.md](../architecture/build-log.md#step-6--database-migration-v1).

### Adding a migration: example

`backend/db/migration/V2__word_counts.sql`:

```sql
ALTER TABLE stories
  ADD COLUMN word_count INTEGER NOT NULL DEFAULT 0 CHECK (word_count >= 0);
```

Then:

```powershell
npm run db:migrate
npm run db:info     # V2 should now show as "Success"
```

And add to the schema test whatever the migration promises (the column, its
check, its default), so CI proves it on a fresh database.

### Messed up locally?

If you haven't pushed the migration yet and just want a clean slate:
`docker compose down -v` (**erases local data**), fix the file, then
`npm run db:up`. Once a migration has been pushed and applied anywhere else,
fix forward with a new version instead.

---

## Moving to a hosted database

**Status (2026-10-04):** done. The live database is a Neon project
(`booklife`, Postgres 17, region `us-east-2`), migrated to V5 with the
command in step 2 below, which read the direct connection string from the
git-ignored `backend/.env.neon.local`. It started empty by Rick's choice;
step 3 (copying local data) was not run. Run step 2 again for every new
migration, before the backend that needs it is deployed.

Your local Postgres lives only on your PC. When BookLife goes online, the
backend needs a database on the internet. The plan is the same for any
provider:

1. **Create the hosted database** (options below).
2. **Run Flyway against it.** This creates the same tables, in the same
   order, including the seeded local account.
3. **Optionally copy your local data** with `pg_dump` / `pg_restore`.
4. **Point the backend at it** by setting `DATABASE_URL` in your backend
   host's settings.

### Free hosted Postgres options

See [../references/free-tier-limits.md](../references/free-tier-limits.md)
for the numbers and when they were checked. In short:

| Provider | Free tier | Things to know |
| --- | --- | --- |
| **Neon** (recommended) | 0.5 GB storage, 100 compute-hours a month, no card | Sleeps after 5 minutes idle; the first query after that takes a moment. Offers a **pooled** connection (hostname contains `-pooler`) for the app and a **direct** one for migrations. |
| **Supabase** | 500 MB, 2 free projects, no card | Projects **pause after about a week without activity**. Direct connections are IPv6-only on free plans; from a home PC use the session pooler string. |
| Render Postgres | 1 GB | **Deleted after 30 days** on the free plan: not suitable. |

Postgres **17** is used locally. Pick 17 on the hosted side too, so dumps
and features match. V1 uses `ON DELETE SET NULL (column)`, which needs
Postgres 15 or newer.

**Storage reality check:** 0.5 GB is plenty for text. A finished novel is
about half a megabyte. Pictures are the one thing that grows: since V9 they
are kept in `art_files`, shrunk to 2000 px as WebP, so about a thousand
fit beside the writing (see `../references/free-tier-limits.md`).

### Step 2 in detail: run Flyway against the hosted database

Providers show a connection string like:

```
postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require
```

Flyway wants the same information split up, in a `jdbc:` URL. Use the
**direct** (non-pooled) connection for migrations. Run from the repo root in
PowerShell, replacing the capitalised parts:

```powershell
docker run --rm `
  -v "${PWD}/backend/db/migration:/flyway/sql:ro" `
  flyway/flyway:11 `
  "-url=jdbc:postgresql://HOST/DBNAME?sslmode=require" `
  "-user=USER" "-password=PASSWORD" `
  -locations=filesystem:/flyway/sql `
  migrate info
```

(The backtick `` ` `` at each line end is PowerShell's line-continuation
character.) You should see `Successfully applied 1 migration`, followed by
the info table.

Run the same command each time you add a migration, **before** you deploy
backend code that needs it. Later this can become a GitHub Actions step.

### Step 3 in detail: copying data with pg_dump / pg_restore

- **`pg_dump`** exports a database to a file.
- **`pg_restore`** loads that file into another database.

Because Flyway already built the tables in step 2, copy **data only**. Both
tools run inside the Postgres container, so you don't need to install them.

```powershell
# 1. Export local data (not the schema, not Flyway's history table)
docker compose exec db pg_dump -U booklife -d booklife `
  --format=custom --data-only --no-owner --no-privileges `
  --exclude-table=flyway_schema_history -f /tmp/booklife.dump
docker compose cp db:/tmp/booklife.dump ./booklife.dump

# 2. Load it into the hosted database (use the DIRECT connection string)
docker run --rm -v "${PWD}:/work" postgres:17-alpine `
  pg_restore --data-only --no-owner --no-privileges `
  -d "postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require" /work/booklife.dump
```

`*.dump` files are git-ignored. Delete `booklife.dump` when you're done: it
contains your writing.

One wrinkle: V1 seeds the local account, so the hosted database already has
that row before the restore. Restore with `--data-only` and expect a
duplicate-key notice for `accounts`; everything else loads.

### Step 4: point the backend at it

On your backend host (see
[backend-hosting-options.md](backend-hosting-options.md)), set:

```
DATABASE_URL=postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require
```

For Neon, use the **pooled** connection string for the app. The backend's
health check will show `"schemaVersion": "10"` (or higher) once it's
connected.
