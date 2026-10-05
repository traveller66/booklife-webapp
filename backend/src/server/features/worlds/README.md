# worlds

The settings a writer builds: a world's name, what it is like, and its
rules (magic, technology, physics, politics). What is inside a world lives in
the sibling feature `world-entries`.

| File                   | Holds                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------- |
| `worlds.schemas.ts`    | the shapes of a new world and a change to one; limits mirror V1's CHECKs on `worlds`                    |
| `worlds.repository.ts` | six static, parameterised queries over `worlds`; every read counts its entries and stories (subqueries) |
| `worlds.service.ts`    | validates, calls the repository, throws `WorldError` (`invalid`, `not_found`)                           |
| `worlds.errors.ts`     | that error type, on the shared `FeatureError` base (`../feature-error.ts`)                              |

Routes: `src/app/api/worlds/route.ts` (list, add) and
`src/app/api/worlds/[id]/route.ts` (one world with the stories set in it:
get, update, delete).

A world belongs to the writer, not to a story, so one world can hold a
series. A story is placed in a world from the stories feature
(`PATCH /api/stories/:id { worldId }`), whose composite foreign key keeps the
world the same account's. **Delete** is real: the world's entries go with it
(V1 cascade) and its stories stay on the shelf with no world set.

**Status:** phase 2, step 15. The account is always the seeded local writer
(`src/server/auth/current-account.ts`) until sign-in in phase 3.
