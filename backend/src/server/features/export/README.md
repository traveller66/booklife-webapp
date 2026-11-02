# export

Everything the writer has, or one piece of it, as one JSON bundle the
website turns into files: a story with its chapters, scenes and prose, cast,
ties, beat sheet, notes, pictures (without their bytes) and world; every
story; one character; everyone; or the whole workshop with its worlds,
notebook and goals.

| File                   | Holds                                                                                                                                                                                    |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `export.schemas.ts`    | the query: a target (`story`, `stories`, `character`, `characters`, `everything`) and, for the two that name one thing, its id                                                           |
| `export.repository.ts` | one static, parameterised read per table, each for the whole account or one story (or world), mapped by the owning feature's own mapper; the targets and every writing day for the goals |
| `export.service.ts`    | validates, reads what the target needs, hangs each piece under its story or world (`bundleStories`, `assembleChapters`, both pure), throws `ExportError` (`invalid`, `not_found`)        |
| `export.errors.ts`     | that error type                                                                                                                                                                          |

Route: `src/app/api/export/route.ts` (`GET /api/export?target=…&id=…`).

The reads are not one page of a list: an export of a notebook of a
thousand notes brings all thousand. They are a dozen queries, run one
after another, not one snapshot; a writer saving while an export runs
could see a scene in its new words and the story's count in its old. One
writer at a keyboard cannot do that, so no transaction is taken for it.

The website (`frontend/src/lib/export-files.ts`) turns a bundle into text
or Markdown files and a `booklife.json` copy of the bundle itself, packed
as a zip in the browser; the API never makes a file.

Every export, of whatever target, also carries the notes tied to no story
(the loose jots) beside the notes hung under their stories: Rick's rule of
2026-11-01, "any and all jots or notes exported", so a backup never leaves
an idea behind.

**Status:** phase 2, step 34. The account is whoever signed in
(`src/server/auth/current-account.ts`, step 23).
