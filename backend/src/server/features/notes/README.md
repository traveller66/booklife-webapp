# notes

The Notebook: ideas, snippets, overheard lines and research clippings,
tagged and searchable. A note belongs to the writer and can be tied to
one of the writer's stories; deleting the story keeps the note. Search is
Postgres's own full-text search in English (V8 keeps a `tsvector` from the
title, the body and the source, with a GIN index), so "dragons" finds
"dragon"; it does not match part of a word or a misspelling.

| File                  | Holds                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `notes.schemas.ts`    | a note (title to 200, body to 50 000, source to 2 000; a title or a body), its tags (cleaned, 40 each, 20 at most), the list's query |
| `notes.repository.ts` | six static, parameterised queries; the list's filters never change the statement's shape; the refusals translated by constraint name |
| `notes.service.ts`    | validates, calls the repository, throws `NoteError`                                                                                  |
| `notes.errors.ts`     | `invalid`, `not_found`, `story_not_found`, on the shared `FeatureError` base                                                         |

Routes: `src/app/api/notes/route.ts` (`GET` with `q`, `tag`, `storyId`;
`POST`), `notes/[id]/route.ts` (`GET`, `PATCH`, `DELETE`),
`notes/tags/route.ts` (`GET` every tag with its count).

**Status:** phase 2, step 17 (2026-10-05).
