# beats

The beat sheet: the fifteen turns of a three-act story, and for each the
writer's own note on what happens there in this story, plus the scene it
happens in once they have decided. The names, explanations and target
places in the book are the website's content (`frontend/src/content/beats.ts`);
the server knows only the fifteen keys.

| File                  | Holds                                                                             |
| --------------------- | --------------------------------------------------------------------------------- |
| `beats.schemas.ts`    | the fifteen keys, and the shape of a save (a note, a scene, or both); V5's limits |
| `beats.repository.ts` | four static, parameterised queries over `story_beats`; a save is one upsert       |
| `beats.service.ts`    | validates, calls the repository, throws `BeatError`                               |
| `beats.errors.ts`     | `invalid`, `not_found`, `scene_not_found`, on the shared `FeatureError` base      |

Routes: `src/app/api/stories/[id]/beats/route.ts` (the beats a story's
writer has touched) and `src/app/api/stories/[id]/beats/[beat]/route.ts`
(one beat: save, clear).

The rules are the database's (migration V5): one row per story and beat
(the unique key the upsert relies on), a beat's scene in its own story
(composite foreign key), the note bounded, and the link cleared, not the
row, when the scene goes. A beat with no row is simply one the writer has
not written about yet; the sheet shows all fifteen regardless.

**Status:** phase 2, step 14c. The account is always the seeded local writer
(`src/server/auth/current-account.ts`) until sign-in in phase 3.
