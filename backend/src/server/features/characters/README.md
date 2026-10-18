# characters

Everyone the writer has made: who they are, what they are like, where they
come from and how they change, and since V12 a sketch of seven prompts to
see each of them whole. A character belongs to the writer and may be in a
story; one with no story is a sketch, an idea kept until a story needs it.
The relationship map is 13b.

| File                       | Holds                                                                                                                                                     |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `characters.schemas.ts`    | the shapes of a new character (under a story, or anywhere with an optional `storyId`) and a change to one; limits mirror V1's and V12's CHECKs             |
| `characters.repository.ts` | static, parameterised queries over `characters`, every read joining the story's title; one asks `stories` whether a story exists                           |
| `characters.service.ts`    | validates, calls the repository, throws `CharacterError` (`invalid`, `not_found`, `story_not_found`, `in_story`)                                           |
| `characters.errors.ts`     | that error type, on the shared `FeatureError` base (`../feature-error.ts`)                                                                                |

Routes: `src/app/api/stories/[id]/characters/route.ts` (the cast of a story:
list, add), `src/app/api/characters/route.ts` (everyone, as summaries with
each story's title; start a character in a story or as a sketch) and
`src/app/api/characters/[id]/route.ts` (one character: get, update, delete).

The story link is the composite foreign key `(story_id, account_id)`, so a
character can never be in another account's story: Postgres refuses the
insert and the feature answers "No such story." (under a story's address) or
a 400 on `storyId` (from the body). `PATCH` with `storyId` places a sketch in
a story, moves a character, or (null) takes them out; while a scene is told
from their point of view, a tie names them or a picture shows them, the
keys from those tables refuse the move and the feature says which
(`in_story`, a 400 on `storyId`). **Delete** is real; there is no put-away
for a character. Deleting a story keeps its cast as sketches (V13; the
writer may ask for them to go too); a sketch belongs to no story and stays.

**Status:** phase 2, step 13a; everyone, sketches and the sketch prompts in
step 31 (V12). The account is whoever signed in
(`src/server/auth/current-account.ts`, step 23).
