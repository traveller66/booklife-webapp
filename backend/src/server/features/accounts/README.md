# accounts

Whose workshop this is. Phase 2 has one account, the local writer that
V1 seeded; this folder reads it and lets the writer set the name the shelf
is called by ("Natahlia’s Stories" rather than "My Stories"). Sign-in in
phase 3 adds accounts and a session; the shape here stays.

| File                     | Holds                                                                |
| ------------------------ | -------------------------------------------------------------------- |
| `accounts.schemas.ts`    | the shape of a name change (1 to 80 characters, trimmed); V1's limit |
| `accounts.repository.ts` | two static, parameterised queries over `accounts`                    |
| `accounts.service.ts`    | validates, calls the repository, throws `AccountError`               |
| `accounts.errors.ts`     | `invalid`, `not_found`, on the shared `FeatureError` base            |

Route: `src/app/api/account/route.ts` (`GET` the current account, `PATCH`
its name). The route, not the service, says whose account it is
(`src/server/auth/current-account.ts`).

**Status:** phase 2, after go-live (2026-10-04).
