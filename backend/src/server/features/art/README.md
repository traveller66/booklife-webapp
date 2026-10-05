# art

Art Grab: the pictures a story needs, kept whole in Postgres. A picture
belongs to the writer and can be kept with one of the writer's stories,
show one of that story's characters, or be a page of the story's picture
book. A world entry shows one through its own `art_asset_id`. The bytes
live in `art_files` (V9), apart from `art_assets`, so a list never reads a
megabyte it does not show; deleting a picture, or its story, deletes them.

Every upload is opened and re-encoded, never stored as sent: its first
bytes must say PNG, JPEG, WebP or GIF (never SVG) and sharp must agree;
then it is turned the right way up, shrunk to 2000 px on its longest side
and written as WebP, which drops what a camera records. A 400 px thumbnail
is made from the result.

| File                 | Holds                                                                                                     |
| -------------------- | --------------------------------------------------------------------------------------------------------- |
| `art.schemas.ts`     | the upload's fields, a change, the list's filters, the page order; a title from a file's name             |
| `art.images.ts`      | the sniff of a file's first bytes, and sharp: check, re-encode, thumbnail, hash (40 megapixels at most)   |
| `art.repository.ts`  | static, parameterised queries; the picture and its file in one statement; refusals translated by name    |
| `art.service.ts`     | validates, prepares the picture, calls the repository, throws `ArtError`                                  |
| `art.errors.ts`      | `invalid`, `not_found`, `story_not_found`, `character_not_found`, on the shared `FeatureError` base       |

Routes: `src/app/api/art/route.ts` (`GET` with `storyId`, `characterId`,
`kind`; `POST`, a multipart form read by `guardUpload`, 10 MB at most),
`art/[id]/route.ts` (`GET`, `PATCH`, `DELETE`), `art/[id]/image` and
`art/[id]/thumbnail` (the bytes, kept privately by the browser for a year),
`stories/[id]/pages/order/route.ts` (`PUT`).

**Status:** phase 2, step 18 (2026-10-05).
