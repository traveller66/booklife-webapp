# stories

The shelf: every story the writer has, on the shelf or put away.

| File                    | Holds                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------ |
| `stories.schemas.ts`    | the shapes of a new story, a change to one, the list query and the delete query; limits mirror V1 |
| `stories.repository.ts` | five static, parameterised queries over `stories`; maps rows to `Story` (camelCase, ISO dates)   |
| `stories.service.ts`    | validates, calls the repository, throws `StoryError` (`invalid`, `not_found`, `world_not_found`) |
| `stories.errors.ts`     | that error type                                                                                  |

Routes: `src/app/api/stories/route.ts` (list, create) and
`src/app/api/stories/[id]/route.ts` (get, update, delete).

**Archiving** (`PATCH { "archived": true }`) sets `archived_at` (migration V2)
and takes the story off the default list; `GET /api/stories?archived=true`
lists what was put away; `archived: false` brings a story back. **Delete** is
real and takes the story's chapters, scenes, beats and art with it. Its
characters are kept, as sketches (V13: the story key clears their link),
unless the request says `?characters=delete`, when they go first in the
same statement (`DeleteStoryQuerySchema`, keep by default).

**Status:** phase 2, step 12. The account is whoever signed in
(`src/server/auth/current-account.ts`, step 23).
