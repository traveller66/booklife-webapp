# world-entries

Everything inside a world, told apart by kind (place, landscape, culture,
religion, history, faction, creature, object, language, map) and nested: a
city inside a region inside a continent.

| File                          | Holds                                                                                                     |
| ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| `world-entries.schemas.ts`    | the kinds, and the shapes of a new entry and a change to one; limits mirror the CHECKs on `world_entries` |
| `world-entries.repository.ts` | six static, parameterised queries over `world_entries` (one asks `worlds` whether a world exists)         |
| `world-entries.service.ts`    | validates, calls the repository, throws `EntryError` (`invalid`, `not_found`, `parent_not_found`, `loop`) |
| `world-entries.errors.ts`     | that error type, on the shared `FeatureError` base (`../feature-error.ts`)                                |

Routes: `src/app/api/worlds/[id]/entries/route.ts` (everything in a world,
without the write-ups: list, add) and `src/app/api/entries/[id]/route.ts`
(one entry: get, update or move, delete).

The database holds the rules (V6), and this feature only translates its
refusals: a parent is in the same world (the composite key
`(parent_id, world_id, account_id)`, refused as `parent_not_found`), and no
entry ends up inside itself however far down (a trigger, refused as `loop`,
which locks the world's row so two moves at once cannot cross). **Delete** is
real; what was inside the entry moves up to the top of the world.

**A picture** (step 18): `artAssetId` names one of the writer's Art Grab
pictures for the entry to show, a map's above all; another account's is
refused by the key (`world_entries_art_fkey`, as `art_not_found`), and
deleting the picture only clears the link.

Not yet: links between entries beyond nesting, and a scene's "Where"
pointing at a place.

**Status:** phase 2, step 15. The account is always the seeded local writer
(`src/server/auth/current-account.ts`) until sign-in in phase 3.
