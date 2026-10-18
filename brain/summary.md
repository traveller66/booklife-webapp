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
| **Last commit** | `a32354b` (step 32: deleting a story asks about its cast, V13); before it `7fd5914` (step 31) |
| **Pushed?** | **No.** `dev` is ahead of GitHub; Rick said not to push yet (2026-10-18) |
| **Live** | `main` through PR #20 (step 30); Neon at **V11** |
| **Migrations waiting for Neon** | **V12** (characters outside stories, the sketch) and **V13** (deleting a story keeps its cast). Both must be applied to Neon before `main` deploys this code, in order, V12 then V13 |
| **Open items** | Rick's go-ahead to push, migrate Neon and merge; the database-usage pass (in progress); Firefox on a real desktop; majors one at a time |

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
