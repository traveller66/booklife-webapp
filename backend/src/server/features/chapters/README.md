# chapters

The shape of the book: a story's chapters in order, and the one read that
returns the whole manuscript (every chapter with its scenes, without their
prose) for the editor's tree, the outline and the beat sheet.

| File                     | Holds                                                                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `chapters.schemas.ts`    | the shapes of a new chapter, a change (title, summary) and an order; V4's limits                                      |
| `chapters.repository.ts` | seven static, parameterised queries over `chapters` (the manuscript read joins in `scenes`); `assembleManuscript()`   |
| `chapters.service.ts`    | validates, calls the repository, throws `ChapterError`; a reorder that renumbered fewer rows than it named is refused |
| `chapters.errors.ts`     | `invalid`, `not_found`, on the shared `FeatureError` base                                                             |

Routes: `src/app/api/stories/[id]/manuscript/route.ts` (the tree),
`src/app/api/stories/[id]/chapters/route.ts` (add a chapter),
`src/app/api/stories/[id]/chapters/order/route.ts` (put the chapters in
order) and `src/app/api/chapters/[id]/route.ts` (one chapter: get, update,
delete).

The rules are the database's (migration V4): a chapter belongs to a story of
the same account, positions are unique per story (deferred, so one statement
can renumber), and deleting a chapter removes its scenes. A new chapter goes
to the end; a title may be empty, in which case the editor shows the number.
Positions need not be contiguous: a deleted chapter leaves a gap, and every
reader orders by position then id.

**Status:** phase 2, step 14a. The account is always the seeded local writer
(`src/server/auth/current-account.ts`) until sign-in in phase 3.
