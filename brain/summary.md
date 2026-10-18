# Summary for Rick

The running summary of BookLife work, newest entry first. Rick's rule
(2026-10-18): keep this up to date, and present it at the start of any
BookLife session that opens with "continue". Each entry says what changed,
where, why, and what it means for the people using the app. The state block
is corrected in place; the entries are only added to.

## State at a Glance

| | |
| --- | --- |
| **Branch** | `dev` |
| **Last commit** | `bb4252b` (step 33: lighter on the database) and the notes commits after it; before it `a32354b` (step 32) and `7fd5914` (step 31) |
| **Pushed?** | **Yes**, on 2026-10-18 after Rick said "so push everything when ready": `dev` is on GitHub. CI on `dev` is running there; its result cannot be read from this machine (no GitHub CLI, private repository), so look at the Actions tab. Not merged to `main`; the live site is unchanged. Vercel makes a preview of `dev`, but it talks to the live API, which lacks the new routes, so its Characters page says "could not read" until `main` catches up |
| **Live** | `main` through PR #20 (step 30); Neon at **V11** |
| **Migrations waiting for Neon** | **V12** (characters outside stories, the sketch) and **V13** (deleting a story keeps its cast). Both must be applied to Neon, V12 then V13, before `main` is merged and deploys this code. Not asked for yet |
| **Open items** | Rick's word, in so many words, to apply V12 and V13 to Neon and merge `dev` into `main`; a week later, read Neon's compute hours to see the health-check change land; pictures out of Postgres if storage nears 0.5 GB; Firefox on a real desktop; majors one at a time |

## 2026-10-18 · Lighter on the database

**What changed.** The health check the hosting probes every few seconds no
longer touches the database. The API waits longer for a sleeping database
to wake instead of failing. Used and expired invite links are cleaned up
when someone signs in. The writing page now keeps unsaved words in the
browser until the server has them, tries again by itself when the workshop
is away (after 5, 15 and 45 seconds, then once a minute), never re-sends
words the server refused, and offers never-saved words back on the next
visit with a Restore or Discard choice. Signing out forgets those copies.

**Where.** `backend/src/app/api/health/route.ts` (`/api/health` is cheap;
`/api/health?database=true` is the deep check), `backend/src/server/db/pool.ts`,
the auth feature (invite pruning at sign-in), `frontend/src/lib/drafts.ts`
(new), `frontend/src/pages/editor/autosave.ts` and the new `DraftNotice`
on the writing page and the chapter page, the guides.

**Why.** Measured before changing anything: Render's health probe ran two
Neon queries every few seconds while awake, so Neon never reached its
five-minute sleep and burned about ten extra compute minutes per visit; a
failed autosave was retried every 1.5 seconds for as long as the page was
open, with nothing kept in the browser; invites were never pruned.
Everything else (queries, indexes, debouncing, page sizes) was already lean.
Pictures live in Postgres by design; at 0.5 GB that holds about a thousand,
so it is flagged, not changed.

**Functional impact.** Nothing visible changes while the workshop answers.
When it does not, the writing page says "Not saved yet. Your words are safe
here; trying again shortly." and keeps trying; close the tab and come back,
and a "Words Never Saved" box offers the words back. Anyone checking the
health address now adds `?database=true` to see the schema version. Neon
should sleep as the free tier intends, which means the first request after
a quiet spell may take a few seconds while it wakes.

**Tested.** Backend 1150 tests (109 files), coverage 99.95 / 99.35 / 100 / 100 on a real Postgres at V13 (the health check never queries unless asked; invite pruning keeps the week's grace); frontend 980 tests (86 files), coverage 97.76 / 92.33 / 97.69 / 98.79 (the retry schedule, the drafts, the notice on both writing pages, sign-out forgetting them); Chromium journeys 117 passed, 4 skipped by design, 1 failed (the one failure was the corkboard autoscroll drag journey on the desktop, untouched by this step and timing-bound under load; rerun alone: 2 passed (8.9s)), two of them new for the away workshop; Prettier clean.

## 2026-10-18 · Deleting a story asks what happens to its characters

**What changed.** The "Delete This Story for Good?" dialog now asks what
should happen to the story's characters, with two choices: keep them as
sketches (chosen by default) or delete them too. The database's own rule
changed to match: a deleted story lets go of its characters instead of
deleting them.

**Where.** Migration `V13__story_delete_keeps_cast.sql` (the story key on
`characters` now clears the link instead of cascading); the stories API
(`DELETE /api/stories/:id` takes `?characters=keep|delete`, keep by
default, one statement either way); the dialog in the story's overview;
the words in `site.ts`.

**Why.** Rick's follow-up to step 31: now that characters can live outside
a story, deleting a story should not silently take them; the writer should
be asked, and keeping should be an option. Keeping is the safe default, so
even an API call that forgets the choice keeps them.

**Functional impact.** Deleting a story keeps its characters unless you
tick "Delete them too". Kept characters appear on the Characters page under
Character Sketches, with their profiles and sketches intact; what tied them
to the deleted story (its scenes' points of view, the ties between them,
pictures kept with the story) goes with the story, as before. Nothing
changes for stories that are only put away. No existing row is touched by
the migration, and it is reversible.

**Tested.** Backend 1148 tests (109 files), coverage 99.95 / 99.44 / 100 / 100 on a real Postgres at V13 (both deletion paths with a point of view, a tie and a picture in place); frontend 963 tests (85 files), coverage 97.75 / 92.3 / 97.66 / 98.79; the stories journey chooses “Delete them too” and the choice is read off the request; Prettier clean.

## 2026-10-18 · Characters of their own, and the sketch (commit `7fd5914`)

**What changed.** A character belongs to the writer and may be in a story
or in none. One with no story is a sketch: a character idea kept until a
story needs it. The Characters page lists everyone (sketches first, with a
Start a Sketch form, then each story's cast). Every profile has The Sketch,
seven prompts (In a Line, Appearance, Voice, Wants, Fears, Wound, Secret),
and a Story picker to place, move or take out a character. A profile has an
address of its own as well as the one under its story.

**Where.** Migration `V12__characters_outside_stories.sql` (the story link
may be empty; seven sketch columns with empty defaults; the key named; two
indexes); the characters API (`GET/POST /api/characters`; `PATCH` takes the
story and the sketch; a move a scene, a tie or a picture would be orphaned
by is refused with the reason); `CharactersPage.tsx` rebuilt,
`CharacterPage.tsx` extended, `lib/characters.ts`, the router, the words.

**Why.** Rick asked for characters viewable apart from their stories,
character ideas outside any story, and a character sketch section. Before
this the database required a story for every character, the Characters
page was only a door into stories, and the profile had no place for
appearance, voice, wants or wounds.

**Functional impact.** Jot a character idea at any time with no story and
find it later; see every character in one place; move characters between
stories or out of them, with a clear message when something still depends
on them; every character, old or new, gets the seven prompts, empty until
written. Nothing existing was removed or renamed; the cast section on a
story page works as before. Security check of the whole app done the same
day: nothing to fix; five minor observations in the session notes.

**Tested.** Backend 1138 tests on a real Postgres at V12 (coverage 99.95 /
99.44 / 100 / 100); frontend 961 (97.77 / 92.29 / 97.73 / 98.82); ten
character journeys in Chromium on phone and desktop; Prettier clean.
