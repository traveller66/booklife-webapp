# characters

The cast of a story: who is in it, what they are like, where they come from
and how they change. Profiles only in this step; the relationship map is 13b.

| File                       | Holds                                                                                           |
| -------------------------- | ----------------------------------------------------------------------------------------------- |
| `characters.schemas.ts`    | the shapes of a new character and a change to one; limits mirror V1's CHECKs on `characters`    |
| `characters.repository.ts` | six static, parameterised queries over `characters` (one asks `stories` whether a story exists) |
| `characters.service.ts`    | validates, calls the repository, throws `CharacterError` (`invalid`, `not_found`)               |
| `characters.errors.ts`     | that error type, on the shared `FeatureError` base (`../feature-error.ts`)                      |

Routes: `src/app/api/stories/[id]/characters/route.ts` (the cast of a story:
list, add) and `src/app/api/characters/[id]/route.ts` (one character: get,
update, delete).

A character belongs to exactly one story. The link is the composite foreign
key `(story_id, account_id)`, so a character can never be added to another
account's story: Postgres refuses the insert and the feature answers "No such
story." **Delete** is real; there is no put-away for a character. Deleting a
story deletes its cast (V1 cascade).

**Status:** phase 2, step 13a. The account is always the seeded local writer
(`src/server/auth/current-account.ts`) until sign-in in phase 3.
