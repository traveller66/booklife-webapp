# BookLife-webapp

A **writer's workshop** for aspiring novelists: your stories, characters,
worlds, timelines and writing goals in one warm, magical place, with tools
that scaffold creativity, organisation, discipline and refinement. Built for
one writer first, architected so it can serve many later.

The website is live at https://booklife-webapp.vercel.app on Vercel's free
plan, with the API on Render and the database on Neon, both on free plans;
the same code runs on your own PC while it is built. BookLife never calls a
paid or closed-source AI service while it runs.

| Phase | What | Status |
| --- | --- | --- |
| **1** | Polished static website, API skeleton with a health check, Postgres with the first tables | ✅ done; the site is live |
| **2** | The writing tools: stories, characters, worldbuilding, goals, notebook, art, and more | 🚧 in progress: My Stories (with the book editor), Characters, Worldbuilding and Goals are live |
| **3** | Hosting on a domain, sign-in, more than one writer | later |

## What's in this repo

It's a **monorepo**: both apps and the database setup live here together.

```
booklife-webapp/
├─ frontend/                 the website: React + TypeScript + Vite, deploys to Vercel
│  ├─ src/content/site.ts    all words, pages and navigation
│  ├─ src/styles/tokens.css  all colours, fonts and sizes
│  └─ public/forest/         the forest photographs (generated: npm run images)
├─ tools/images/             shrinks the photo originals for the web
├─ backend/                  the API: Next.js route handlers, runs locally in phase 1
│  ├─ db/migration/          Flyway SQL migrations (V1__init.sql, ...)
│  └─ src/server/features/   one folder per feature
├─ brain/                    everything written down (see brain/README.md)
│  ├─ architecture/          how it is built, and the decision log
│  ├─ references/            external facts we depend on, each one dated
│  ├─ docs/                  how-to guides (start with end-to-end-process.md)
│  └─ chat-history/          one dated summary per working session
├─ .github/workflows/        checks every push; deploys the website
├─ docker-compose.yml        local Postgres 17 + Flyway
└─ package.json              shortcut scripts (no dependencies of its own)
```

## Quick start

**Prerequisites:** Node.js 20 or newer, Git, and Docker Desktop (running).
No Java needed: Flyway runs from its Docker image.

```powershell
npm run setup                                    # install frontend + backend packages
Copy-Item backend\.env.example backend\.env.local
npm run db:up                                    # start Postgres, apply migrations
npm run dev:backend                              # terminal 1 → http://localhost:8457/api/health
npm run dev:frontend                             # terminal 2 → http://localhost:5174
```

Before committing: `npm run check` (typecheck, lint, tests) and `npm run format`.

| Address | What |
| --- | --- |
| http://localhost:5174 | the website |
| http://localhost:8457/api/health | backend health check (should say `"ok"`; add `?database=true` to check the database and see its schema version) |
| `localhost:5434` | Postgres (user `booklife`, password `booklife_local`, local only) |

Ports are offset from the usual defaults so BookLife and SpaceLife can run
side by side on the same PC.

## Guides

All of these live in [brain/docs/](brain/docs/); the wider notes, architecture,
external references and session history, are in [brain/](brain/README.md).

| Guide | Read it when you want to... |
| --- | --- |
| [end-to-end-process.md](brain/docs/end-to-end-process.md) | see the whole journey as a checklist, from PC to live site |
| [local-development.md](brain/docs/local-development.md) | run and troubleshoot everything on your PC |
| [setup-guide.md](brain/docs/setup-guide.md) | set it up from nothing on another PC, with accounts of your own: the long version, written for a second person running their own fork |
| [command-reference.md](brain/docs/command-reference.md) | every command on one page |
| [database-migrations.md](brain/docs/database-migrations.md) | change the database, or move it to Neon or Supabase |
| [vercel-hosting.md](brain/docs/vercel-hosting.md) | put the website online, or add a custom domain |
| [github-actions-vercel.md](brain/docs/github-actions-vercel.md) | understand the CI checks and the deploy options |
| [backend-hosting-options.md](brain/docs/backend-hosting-options.md) | put the backend online for free |
| [claude-design.md](brain/architecture/claude-design.md) | give the site a big visual upgrade (optional) |

## Secrets

Real settings live in git-ignored `.env.local` files, or in a host's
dashboard, and never in the code. The `.env.example` files show which settings
exist and stay blank. Anything the website (`frontend/`) uses ends up public,
so secrets belong only in `backend/.env.local`.
