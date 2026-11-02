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
read the request, run the guards (`src/server/http/write-guards.ts` wraps the
three in `guards.ts` for any write), take the account from
`src/server/auth/current-account.ts`, call the service, and map its result
or typed error (`src/server/http/feature-errors.ts`) to a response from
`src/server/http/responses.ts`. Services are async throughout, so a refusal
is always a rejection.

Every table carries `account_id`, and every repository takes it as a
parameter, so sign-in (step 23) arrived without touching the SQL: a route
asks `authenticate()` whose request it is and hands that account on.

## Planned folders

Phase 2, in roughly this order. Those marked ✅ exist; `stories` is the pattern and `characters` shows how a
feature nests under another, and since V12 stands on its own too. Every feature's error extends
`feature-error.ts` in this folder, so the route layer handles them all alike.

| Folder             | Tables                                    | Routes                                                                                                                                                                                                           |
| ------------------ | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `accounts` ✅ | `accounts` | `GET/PATCH /api/account` (the account signed in: its name, its time zone, its email and whether it is the owner) |
| `auth` ✅ | `accounts` (email, password), `sessions`, `invites` | `GET /api/auth/session`, `POST /api/auth/register`, `login`, `logout`, `reset`, `invite` (open to anyone; ten attempts a minute) |
| `family` ✅ | `accounts`, `invites` | `GET /api/family`, `POST /api/family/invites`, `DELETE /api/family/invites/:id` (the owner only) |
| `stories` ✅       | `stories`                                 | `GET/POST /api/stories`, `GET/PATCH/DELETE /api/stories/:id` (`DELETE ?characters=keep\|delete`, keep by default since V13)                                                                                                                                                     |
| `characters` ✅    | `characters`                              | `GET/POST /api/stories/:id/characters` (a story's cast), `GET/POST /api/characters` (everyone; start one in a story or as a sketch), `GET/PATCH/DELETE /api/characters/:id` (`PATCH storyId` places, moves or takes out) |
| `relationships` ✅ | `character_relationships`                 | `GET/POST /api/stories/:id/relationships`, `GET/PATCH/DELETE /api/relationships/:id`                                                                                                                             |
| `chapters` ✅      | `chapters`                                | `GET /api/stories/:id/manuscript`, `GET /api/stories/:id/manuscript/prose`, `POST /api/stories/:id/chapters`, `PUT /api/stories/:id/chapters/order`, `GET/PATCH/DELETE /api/chapters/:id`                                                                 |
| `scenes` ✅        | `scenes`                                  | `POST /api/chapters/:id/scenes`, `PUT /api/chapters/:id/scenes/order`, `GET/PATCH/DELETE /api/scenes/:id`                                                                                                        |
| `beats` ✅         | `story_beats`                             | `GET /api/stories/:id/beats`, `PUT/DELETE /api/stories/:id/beats/:beat`                                                                                                                                          |
| `worlds` ✅        | `worlds`                                  | `GET/POST /api/worlds`, `GET/PATCH/DELETE /api/worlds/:id` (the world and the stories set in it)                                                                                                                 |
| `world-entries` ✅ | `world_entries`                           | `GET/POST /api/worlds/:id/entries`, `GET/PATCH/DELETE /api/entries/:id`                                                                                                                                          |
| `goals` ✅         | `writing_days`, the targets on `accounts` | `GET/PATCH /api/goals` (today, the week, the streak, thirty days; the targets). Postgres writes the days (V7's trigger on `scenes`)                                                                              |
| `notes` ✅         | `notes`                                   | `GET/POST /api/notes` (search with `q`, filter by `tag` and `storyId`), `GET/PATCH/DELETE /api/notes/:id`, `GET /api/notes/tags`                                                                                 |
| `art` ✅           | `art_assets`, `art_files`                 | `GET/POST /api/art` (filter by `storyId`, `characterId`, `kind`; the upload is a multipart form), `GET/PATCH/DELETE /api/art/:id`, `GET /api/art/:id/image` and `/thumbnail`, `PUT /api/stories/:id/pages/order` |
| `export` ✅        | reads every table above                   | `GET /api/export?target=story\|stories\|character\|characters\|everything&id=…` (one JSON bundle the website turns into files; step 34)                                                                             |
| `announcements`    | `announcements`                           | `GET /api/announcements`, write routes for the owner                                                                                                                                                             |
| `donations`        | (later)                                   | a link to a free donation page; no money handled here                                                                                                                                                            |

## Testing a feature

- Schemas: every rule, with hostile input (wrong types, oversized strings,
  injection strings, unknown keys).
- Repository: against a real Postgres (Docker locally, a service in CI),
  including the injection strings, proving parameter binding holds.
- Service: with a fake repository, every branch and every typed error.
- Route: call the exported `GET`/`POST` with a `Request`, assert status,
  headers and body; no server needed.
