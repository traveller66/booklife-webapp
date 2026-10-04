# relationships

Who matters to whom: the ties between a story's characters, drawn as the
relationship map on the story page and listed on each profile.

| File                          | Holds                                                                                                     |
| ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| `relationships.schemas.ts`    | the shapes of a new relationship (two characters, a kind, a note) and a change (kind, note); V3's limits  |
| `relationships.repository.ts` | six static, parameterised queries over `character_relationships`, joined to both characters' names        |
| `relationships.service.ts`    | validates, sorts the pair into canonical order, calls the repository, throws `RelationshipError`          |
| `relationships.errors.ts`     | `invalid`, `not_found`, `character_not_found`, `already_linked`, on the shared `FeatureError` base        |

Routes: `src/app/api/stories/[id]/relationships/route.ts` (a story's
relationships: list, add) and `src/app/api/relationships/[id]/route.ts`
(one relationship: get, update, delete).

A relationship is **one row per pair**, read from both sides. The rules are
the database's (migration V3): `character_a < character_b` makes the row
canonical and forbids a self-relation, a unique key allows one row per pair,
and both characters are referenced together with the story and the account,
so a pair can never span two stories or two accounts. This folder only
translates Postgres's refusals into the feature's errors. Kinds are
symmetric; for a one-way tie (mentor) the note says which way.

**Status:** phase 2, step 13b. The account is always the seeded local writer
(`src/server/auth/current-account.ts`) until sign-in in phase 3.
