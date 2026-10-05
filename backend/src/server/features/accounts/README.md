# accounts

Whose workshop this is: the account signed in (step 23; the first to
register claimed the writer V1 seeded). This folder reads it and lets the writer set the name the shelf
is called by ("Natahlia’s Stories" rather than "My Stories") and the time
zone their writing days are counted in (V7; the website sends the
browser's zone). Sign-in in phase 3 adds accounts and a session; the shape
here stays.

| File                     | Holds                                                                                              |
| ------------------------ | -------------------------------------------------------------------------------------------------- |
| `accounts.schemas.ts`    | the shape of a change: a name (1 to 80 characters, trimmed; V1's limit), a zone's name (to 64)     |
| `accounts.repository.ts` | two static, parameterised queries over `accounts`; a zone Postgres does not know becomes `invalid` |
| `accounts.service.ts`    | validates, calls the repository, throws `AccountError`                                             |
| `accounts.errors.ts`     | `invalid`, `not_found`, on the shared `FeatureError` base                                          |

Route: `src/app/api/account/route.ts` (`GET` the current account, `PATCH`
its name or its zone). The route, not the service, says whose account it
is (`src/server/auth/current-account.ts`). The word targets live on the
same row but belong to `goals`.

**Status:** phase 2, after go-live (2026-10-04); the time zone, step 16.
