# BookLife — notes for Claude

A writer's workshop for aspiring novelists, built for one writer first and
architected for many. Monorepo: `frontend/` React + Vite, `backend/` Next.js
route handlers, Postgres in Docker with Flyway migrations.

## Read first

1. [brain/README.md](brain/README.md) — map of everything written down.
2. [brain/architecture/overview.md](brain/architecture/overview.md) — how the
   system fits together and the rules the code follows.
3. [brain/chat-history/](brain/chat-history/) — the newest file says what the last
   session did and what it left unverified.

Check [brain/references/](brain/references/) before asserting an external fact
(free-tier limits, library licences, word-list sources). Those files are dated.

## Working agreements

- **Build side by side with Rick.** Before writing code, installing software,
  creating or changing files, or running git commands that change state,
  present the plan and wait for approval. For each such step, ask whether he
  wants to do it himself.
- **No AI at runtime.** BookLife itself never calls Claude, Anthropic's API, or
  any paid or closed-source AI service. Build features without AI wherever
  possible; if one truly needs it, propose a free open-source option first.
- **Free tier only.** If a step would cost money, stop and flag it.
- **Branch `dev`.** `main` holds releases; merge `dev` into `main` when things
  are stable.
- **`npm run check` before committing** — typecheck and lint, both apps.
- **Flyway owns the schema.** Add a new `backend/db/migration/V*__*.sql`; never
  edit an applied migration and never create tables from application code.
- **Secrets live in `backend/.env.local`.** Never in a `VITE_` variable, never in
  a commit, never in `brain/`. `.env.example` stays blank.
- **Ports:** Postgres 5434, backend 8457, frontend 5174, so BookLife and
  SpaceLife can run at the same time.
- **Layering:** route handlers do HTTP only, services do the work, repositories
  hold the SQL. Keep pure logic separable so it can be checked without a
  browser or a server.
- **Every table carries `account_id`**, even while there is one account, so
  adding sign-in later doesn't mean rewriting the schema.
- **Say what you verified.** Typechecking is not testing; note anything written
  but never run, and add it to the session summary.
- **Leave `brain/architecture/claude-design.md` exactly as it is.**

## Commands

```powershell
npm run db:up        # Postgres + Flyway
npm run dev:backend  # http://localhost:8457
npm run dev:frontend # http://localhost:5174
npm run check        # typecheck + lint, both apps
```

## Ending a session

Add a dated summary to `brain/chat-history/` using the template in that folder's
README, and correct anything in `brain/` that your work made untrue. Durable
decisions also get an entry in `brain/architecture/decision-log.md`.
