# stories

The shelf: every story the writer has, on the shelf or put away.

| File                    | Holds                                                                                           |
| ----------------------- | ----------------------------------------------------------------------------------------------- |
| `stories.schemas.ts`    | the shapes of a new story, a change to one, and the list query; limits mirror V1's CHECKs       |
| `stories.repository.ts` | five static, parameterised queries over `stories`; maps rows to `Story` (camelCase, ISO dates)  |
| `stories.service.ts`    | validates, calls the repository, throws `StoryError` (`invalid`, `not_found`, `world_not_found`) |
| `stories.errors.ts`     | that error type                                                                                 |

Routes: `src/app/api/stories/route.ts` (list, create) and
`src/app/api/stories/[id]/route.ts` (get, update, delete).

**Archiving** (`PATCH { "archived": true }`) sets `archived_at` (migration V2)
and takes the story off the default list; `GET /api/stories?archived=true`
lists what was put away; `archived: false` brings a story back. **Delete** is
real and cascades to the story's characters and art.

**Status:** phase 2, step 12. The account is always the seeded local writer
(`src/server/auth/current-account.ts`) until sign-in in phase 3.
