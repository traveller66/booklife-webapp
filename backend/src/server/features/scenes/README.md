# scenes

The prose. A scene is the unit a writer drafts in: a stretch of text with a
title, a summary for the outline, what it is for, where it happens, whose
eyes it is seen through, and how tense it is. Scenes sit in chapters.

| File                   | Holds                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `scenes.schemas.ts`    | the shapes of a new scene, a change (any field, or a move to another chapter), and an order; V4's limits            |
| `scenes.repository.ts` | seven static, parameterised queries over `scenes`; a move and a reorder are each one statement                      |
| `scenes.service.ts`    | validates, calls the repository, throws `SceneError`; a reorder that renumbered fewer rows than it named is refused |
| `scenes.errors.ts`     | `invalid`, `not_found`, `chapter_not_found`, `character_not_found`, on the shared `FeatureError` base               |

Routes: `src/app/api/chapters/[id]/scenes/route.ts` (add a scene to a
chapter), `src/app/api/chapters/[id]/scenes/order/route.ts` (put a chapter's
scenes in order) and `src/app/api/scenes/[id]/route.ts` (one scene, prose
included: get, update, delete).

The rules are the database's (migration V4): a scene's chapter must be in
its story and its point-of-view character must be in its story (composite
foreign keys), positions are unique per chapter (deferred, so one statement
can renumber), and `word_count` is a generated column, so it is always true
to the body. A new scene goes to the end of its chapter; a move (`chapterId`
in a patch) goes to the end of the new chapter. The body is plain text, up
to 200 000 characters, which fits the 256 KB request limit.

**Status:** phase 2, step 14a. The account is always the seeded local writer
(`src/server/auth/current-account.ts`) until sign-in in phase 3.
