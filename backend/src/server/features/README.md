# Features

One folder per feature. Each folder holds up to four kinds of file, and the
rule between them is strict so that every layer can be tested on its own:

| File                   | Does                                                                                               | Never does                                        |
| ---------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `<name>.schemas.ts`    | zod schemas for every input the feature accepts (bodies, query strings, ids)                       | touch the database or the request                 |
| `<name>.repository.ts` | the SQL, always parameterised (`$1`, `$2`, …), returning plain rows                                | validate, decide, or build SQL from strings       |
| `<name>.service.ts`    | the work: validates with the schemas, calls the repository, applies the rules, throws typed errors | know about HTTP (status codes, headers, requests) |
| `README.md`            | what the feature is for, and its status                                                            |                                                   |

The route handlers live in `src/app/api/<name>/route.ts` and do HTTP only:
read the request, run the guards (`src/server/http/guards.ts`), call the
service, map its result or typed error to a response from
`src/server/http/responses.ts`.

Every table carries `account_id`. Phase 1 has one account; every repository
still takes it as a parameter so sign-in can be added later without touching
the SQL.

## Planned folders

Phase 2, in roughly this order. None exist yet; this list is so the layout
is agreed before the first one lands.

| Folder          | Tables                               | Routes                                                       |
| --------------- | ------------------------------------ | ------------------------------------------------------------ |
| `accounts`      | `accounts`                           | the single local account now; sign-in later                  |
| `stories`       | `stories`                            | `GET/POST /api/stories`, `GET/PATCH/DELETE /api/stories/:id` |
| `characters`    | `characters`                         | nested under a story                                         |
| `settings`      | `story_settings` (places and worlds) | nested under a story                                         |
| `art`           | `art_assets`                         | upload and list, per story                                   |
| `announcements` | `announcements`                      | `GET /api/announcements`, write routes for the owner         |
| `donations`     | (later)                              | a link to a free donation page; no money handled here        |

## Testing a feature

- Schemas: every rule, with hostile input (wrong types, oversized strings,
  injection strings, unknown keys).
- Repository: against a real Postgres (Docker locally, a service in CI),
  including the injection strings, proving parameter binding holds.
- Service: with a fake repository, every branch and every typed error.
- Route: call the exported `GET`/`POST` with a `Request`, assert status,
  headers and body; no server needed.
