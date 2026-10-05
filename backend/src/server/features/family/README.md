# family

The owner's Family page (step 23): everyone who can sign in, the links
still waiting, a new join link (with a note: who it is for) or a reset link
for one person, cancelling a link, and how much of the free database is
used. Only the owner gets past the first check of any method; anyone else
signed in is answered 403. A link's code is in the answer that makes it,
once, and stored only as its hash.

| File | Holds |
| --- | --- |
| `family.repository.ts` | members, waiting invites, making one (a reset only for someone who can sign in), cancelling, `pg_database_size` |
| `family.service.ts` | the owner check, the code made and hashed, Neon's 0.5 GB as the limit shown |

Routes: `src/app/api/family/route.ts` (`GET`), `family/invites/route.ts`
(`POST`), `family/invites/[id]/route.ts` (`DELETE`).

**Status:** step 23 (2026-10-05).
