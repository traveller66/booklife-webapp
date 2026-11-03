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
| **Last commit** | `8e3a8d9` on `dev` (step 35, the birthday greeting, code and notes in one), then this note; `main` is at `0750200` (`dev` merged in from this PC on Rick's "push" and "deploy it", 2026-11-03, on top of `c1fc43d`, his PR #31 of the same day that took step 34 to `main`) |
| **Pushed?** | **Yes.** `dev` pushed on Rick's "push" (`c39cbca..8e3a8d9`), `main` on "deploy it" (`c1fc43d..0750200`). Vercel after the push: serves `index-Cbnd2QSQ.js` within a few minutes, the same bundle the local build made, with the fingerprint in it and no address. `dev` is level with `main` but for this note |
| **Live** | `main` through step 35: the export (step 34, Rick's PR #31, served as `index-BCOOlZem.js` before this merge) and the birthday greeting (`0750200`; Vercel serves `index-Cbnd2QSQ.js` within a few minutes, the same bundle the local build made, with the fingerprint in it and no address); API at V13, Neon at **V13** |
| **Migrations waiting for Neon** | None. Steps 34 and 35 add no migration; V12 and V13 were applied on 2026-10-19 at 17:55 UTC |
| **Open items** | Hear the greeting's sound on a real device (no session can); the live greeting is Natahlia's to see today; Dependabot's new frontend branch (`frontend-ab033961ed`, seen on the fetch) when Rick wants; an import that reads `booklife.json` back, if ever wanted (the pictures' bytes are not wanted: Rick, 2026-11-01, "dont worry about pictures"); the setup guide's first real test is Rick's daughter following it on her own PC, which no session can do; click through the live Characters page signed in (a sketch, a move between stories); read Neon's compute hours to see the health-check change land (planned for around 2026-10-25, not yet done); ESLint 9 is end-of-life by npm's warning, so ESLint 10 and the other majors one at a time, by hand; pictures out of Postgres if storage nears 0.5 GB; Firefox on a real desktop |

## 2026-11-03 · A Birthday Greeting for Natahlia

**What changed.** On 3 November, when Natahlia signs in or opens the site
already signed in, a card comes up over everything: "Happy Birthday,
Natahlia!" and "Your parents love you!!!", confetti fired from both bottom
corners of the screen and falling across it, a party-popper pop and then
Happy Birthday played on a soft synthesised tone. "Hooray!" closes the
card; the tune finishes on its own. It comes back every half hour while she
stays signed in, and goes if she signs out. Nobody else ever sees it, and
on any other day neither does she. With reduced motion there is no
confetti; the card and the tune stay.

**Where.** Frontend only. `content/site.ts` holds the birthday list
(`celebrations`: whose, as a SHA-256 fingerprint of the sign-in email so
the public JavaScript carries no address; the month and day; the words)
and the Hooray! button. `lib/celebrations.ts` (the fingerprint and the
look-up by the device's date), `lib/confetti.ts` (the pieces, gravity,
air, the drawing), `lib/fanfare.ts` (the tune as notes and the Web Audio
graph), `components/BirthdayGreeting.tsx` in the shell. Two Chromium
journeys with the clock on 3 November. Notes: build log step 35, the
decision log, the overview, `references/happy-birthday.md` (the melody is
public domain), `chat-history/2026-11-03-birthday-greeting.md`.

**Why.** Rick asked for it on the day, 2026-11-03: "a big pop up that says
'happy birthday Natahlia! your parents love you!!!' with screen confetti
and noise", for her alone, every 3 November, at sign-in and every 30
minutes. No library and no audio file: the confetti is a hundred lines of
the site's own logic on a canvas, the way Tesni is done, and the sound is
made by the browser, so nothing is fetched and nothing the site's strict
policy refuses. A browser plays sound only after a click or a key, so after
signing in it plays at once; arriving already signed in, her first click or
key starts it, the Hooray button included.

**Functional impact.** Nothing changes for anyone but Natahlia, and for
her only on the day. The list can hold the rest of the family's birthdays
as more entries. The greeting is not live until `dev` is merged into
`main` and Vercel deploys: today is the day, so that merge is the thing to
do.

**Tested.** Frontend `npm run check`: 1,080 tests in 94 files,
coverage 97.74 / 92.39 / 97.52 / 98.77. Chromium, phone and desktop: the
two birthday journeys (the card on 3 November for her address, under the
live policy, axe clean, back after thirty minutes; nothing for anyone else
or on the 4th), with the home and sign-in journeys: 36 of 36 after one
journey-only fix. By hand on a real backend and a throwaway database:
registered as a test Natahlia, the card, confetti and words came up at
once, today being the day, and Hooray! closed it. Not heard: the sound
(the pane has no speakers a session can hear; the graph is tested, and
the live policy refuses nothing). Not run: the rest of the Chromium suite,
Firefox, WebKit, the backend's check (untouched).

## 2026-11-01 · Export: Your Work as Files You Keep

**What changed.** A seventh tool, Export, at `/export`: one story as a
folder of files (the book as one file, every scene with its outline above
the prose, the cast, the ties, the beat sheet, the notes, a list of the
pictures, the world and its entries), every story (put-away ones in their
own folder, only the worlds a story is set in), one character as one file,
everyone (sketches in one folder, a folder per story's cast), or the whole
workshop (stories, sketches, every world, the notebook, the pictures
listed, the goals). Every zip, whatever it is of, also carries the notes
tied to no story under `Notebook/`, on Rick's rule that any and all jots
and notes are exported. Plain text or Markdown; a zip that opens as a
folder, made in the browser; `About This Export.txt` at the top and
`booklife.json`, the data itself, at the bottom of every one. A story's
overview ends in "Keep a Copy", and a profile's header has "Export this
character"; both arrive on the page with that item chosen.

**Where.** Backend: a new feature `export` (`GET /api/export?target=…`)
that reads every table in one request, no page limit. Frontend:
`lib/export.ts`, `lib/export-files.ts`, `lib/zip.ts` (fflate 0.8.3, MIT,
no dependencies), `pages/ExportPage.tsx`, the tool and its words in
`content/site.ts`, the two links, the fake API, two Chromium journeys.
Notes: build log step 34 with the flow and the folder tree, the decision
log, the overview, `references/fflate.md`,
`chat-history/2026-11-01-export-overhaul.md`.

**Why.** Rick asked for it on 2026-11-01: until now the only export was the
manuscript download, one story's prose as one file, and everything else a
story holds stayed in BookLife. One request for the whole bundle keeps a
sleeping Render and Neon to one round trip and no list cut at a page.

**Functional impact.** Any writer can take their work out of BookLife
whole, as files any computer opens, and keep a backup of everything with
the data alongside for a future import. Nothing changes for the existing
pages beyond the two links and the seventh card. Pictures are listed, not
included.

**Tested.** Backend `npm run check` against the Docker Postgres: 1,197
tests, coverage 99.95 / 99.38 / 100 / 100. Frontend `npm run check`: 1,026
tests, coverage 97.66 / 92.29 / 97.6 / 98.72. Chromium, phone and desktop:
the export journeys (a story's zip really saved and unzipped to the six
files promised, axe clean; a character's `.md`) and the home journey at
seven cards, 22 passed, 2 skipped by design. Not run: the rest of the
Chromium suite, Firefox, WebKit, the live site by hand (deployed on "deploy it": Vercel serves `index-Cbnd2QSQ.js` within a few minutes, the same bundle the local build made, with the fingerprint in it and no address).

## 2026-10-20 · More Room for the Unit Tests

**What changed.** One setting in the frontend's test set-up: Testing
Library's `findBy*` and `waitFor` now wait up to five seconds for what they
look for, where they gave up after one. Nothing the writer sees; nothing in
the app.

**Where.** `frontend/src/test/setup.ts` (`configure({ asyncUtilTimeout:
5000 })`, with the reason beside it); this entry,
`chat-history/2026-10-20-more-room-for-the-unit-tests.md`, the build log,
the decision log.

**Why.** The night before, the full-width unit run missed three or four
fetch-then-render tests at the one-second wait whenever the PC was short of
memory, on the old package versions as on the new, while the same files
passed alone and the suite passed on eight workers. Rick chose, of the three
options offered, to raise the wait. Five seconds is the patience the browser
journeys' `expect()` already has, and well inside Vitest's fifteen-second
test budget; a test that truly fails now waits five seconds before saying
so, and no longer.

**Functional impact.** None for the app or the live site. For the work:
`npm run check` holds at full width on this PC again, so a red check means a
real failure rather than a busy evening.

**Tested.** `npm run check` in `frontend/` at the default worker count while
a game (AION2, about 3 GB) had the PC at 57 percent CPU with 2.4 GB of 16 GB
free: typecheck and lint green, 982 tests in 86 files passed, coverage
97.74 / 92.33 / 97.69 / 98.79, 91 s with jsdom set-up 59 percent of it, no
React warning. The same kind of evening failed three or four tests at one
second the night before. Not done: the Chromium journeys (Playwright times
them on its own; nothing of theirs changed), and a reading of how long the
once-failing tests actually waited (Vitest prints single tests only for
failing files).

## 2026-10-20 · The Nine Frontend Updates and the Setup Guide Are Live

**What changed.** Nothing new was written; what was on `dev` went live.
On Rick's "push merge and deploy" (the evening of 2026-10-20), `dev` was
merged into `main` from this PC (`5d690d7`, a merge commit, pushed at
00:44 UTC on the 21st) and the hosts redeployed from it.

**Where.** `main` on GitHub; the website on Vercel and the API on Render,
which both redeploy from `main`. Neon untouched: no migration was on `dev`.

**Why.** `dev` had been five commits ahead of `main` (PR #28's nine
frontend updates, checked here on 2026-10-19, and four notes commits, the
setup guide among them), with nothing waiting on Neon, so the merge was
only a push away. The first attempt was refused as non-fast-forward: the
local `main` was still at `21da2ce`, two of Rick's GitHub merges behind; it
was reset to `origin/main` and merged again. Nothing was lost (the stale
merge commit was never pushed). Lesson for the notes: reset local `main` to
`origin/main` before every merge made here, since Rick merges on GitHub.

**Functional impact.** The live site now runs on React 19.3.1 and the other
eight updates; nothing a writer sees changes. The setup guide is in `main`
for anyone who clones it.

**Tested.** At 00:45 UTC, a minute after the push, Vercel served
`index-CjvF2VNv.js`, the same name as a local build of the merged tree
(PR #27's bundle was `index-DmDQ3jpi.js`); the live API's cheap health
check answered 200 in 0.18 s and the deep one 200 with `schemaVersion` 13.
Not done: a signed-in click through the live Characters page, still Rick's.

## 2026-10-20 · A Setup Guide for a Second Person

**What changed.** Nothing in the app. A new guide,
`brain/docs/setup-guide.md` (also a Claude doc, "BookLife Setup Guide"),
takes someone new to terminals from an empty PC to BookLife running at home
with accounts of their own, and optionally to a copy on the internet: twelve
sections, with the accounts (and each service's age rule), the four
programs, fork then clone, the database, the settings file, the first start
and claiming the workshop, the daily restart and pulling the parent's
changes, hosting on their own Neon, Render and Vercel, a troubleshooting
table and a glossary. The README's guide list links it and
`local-development.md` points to it.

**Where.** `brain/docs/setup-guide.md` (new), `README.md`,
`brain/docs/local-development.md`, this entry,
`chat-history/2026-10-20-setup-guide.md`, the build log, the decision log.

**Why.** Rick asked for it after the same guide was written for SpaceLife
earlier today, so his daughter can run BookLife on her own computer from her
own fork. Fork rather than clone because her pushes then stay in her
repository and Render, Vercel and GitHub Actions can only attach to a
repository she owns; the repository is private, so the collaborator
invitation comes first.

**Functional impact.** None for the app. For a second person: every command
and setting in the guide is read from the code as it stands (the npm
scripts, `docker-compose.yml`, `.env.example`, `env.ts`, `vite.config.ts`,
`vercel.json`, `ci.yml`, the thirteen migrations), and the two files a fork
must change before hosting are named: `frontend/vercel.json` and the test in
`frontend/src/test/security.test.ts` that pins its Render address.

**Tested.** Every command checked against the script or file it comes from;
the repository's visibility checked with an unauthenticated GitHub API call
(404, so private); the age rules read from GitHub's, Render's and Vercel's
terms pages and Neon's, Docker's licence page and nodejs.org's release list,
all on 2026-10-20. Not done: the guide was not followed on a fresh machine,
and no account was created anywhere.

## 2026-10-19 · The Nine Frontend Updates, Checked

**What changed.** Nothing in the app. Rick merged Dependabot's PR #28 into
`dev` on GitHub at 22:26 (`d44494a`): React and react-dom 19.3.1,
@axe-core/playwright 4.14.0, Playwright 1.64.1, Vitest and its coverage
5.0.5, jsdom 30.1.3, marked 18.1.1, typescript-eslint 8.71.2. The session
opened for that bump ran the frontend's full check and the Chromium
journeys on his tip and found the app sound; what it did find was a tired
PC.

**Where.** `frontend/package.json` and its lockfile (Rick's merge);
`frontend/node_modules` (`npm ci`, 378 packages, no vulnerabilities;
Chromium 156 serves Playwright 1.64.1 as it did 1.64.0). No file of the app
or its tests changed. Notes: this entry,
`chat-history/2026-10-19-nine-frontend-updates-checked.md`, the build log,
the decision log.

**Why.** Dependabot's twelve-update pull request (#26) could not follow the
push of `dev`, which already carried six of the twelve: three minutes after
the push it closed #26 and opened #28 with the other nine, cut from the new
tip, a clean merge. Rick merged it on CI's word, as he had #25; the check
here is the second opinion the working agreement asks for, with two things
worth watching: React 19.3.1 in the unit tests, and axe-core 4.14's rules
reaching the journeys through @axe-core/playwright, where axe runs with
real CSS.

**Functional impact.** None visible. The website on `dev` renders on React
19.3.1, whose only change is to Server Components' transport, which
BookLife does not use. Nothing is live from this: `dev` is three commits
ahead of `main`, the bump and two notes.

**Tested.** Typecheck and lint green. The unit suite at full width (27
forked jsdom workers on a PC with 4.7 GB of 16 GB free) missed three, then
four, tests at Testing Library's one-second wait for an empty state after a
fake fetch, a different set each run; the same suite with the previous
versions put back (Vitest 5.0.3, React 19.3.0, jsdom 30.1.2) missed four
the same way, so the machine, not the bump, was at fault. On eight workers:
982 tests in 86 files, coverage 97.74 / 92.33 / 97.69 / 98.79, no test over
a second. The journeys on fourteen workers took 18 minutes and lost 80 of
122 to timeouts and browser contexts the machine could not keep alive, with
no accessibility violation reported anywhere; on four workers, against the
same build: 118 passed, 4 skipped by design, 3.0 minutes, both corkboard
drag journeys and every axe check (axe 4.14, colour contrast included)
among them. Not done: Firefox and WebKit in Docker (no journey changed).

## 2026-10-19 · Dependabot's Three Bumps of 2026-10-14

**What changed.** The packages the app is built and tested with moved up a
notch, nothing the writer sees: Prettier 3.9.10 (the formatter), Next 16.4
(the API's framework), and in the website's toolbox Playwright 1.64, Vite
7.3.7, axe-core 4.14 and jsdom 30.1.2, with small type and lint updates on
both sides. One real find came with axe-core 4.14: its accessibility check
no longer takes a button's name from the picture inside it, so the three
icon-only Close buttons (the Jot dialog, the menu sheet, the binder's
drawer) had no name for it. They now carry their name on the button itself.

**Where.** Root, `backend/` and `frontend/` package files (Dependabot's
branches, merged one at a time); `JotButton.tsx`, `AppShell.tsx`,
`Binder.tsx` and `Icon.tsx` (the names); `AppShell.test.tsx` and
`Binder.test.tsx` (an axe check with the sheet and the drawer open);
`src/test/setup.ts` (jsdom answers "no canvas" quietly, which axe 4.14 now
asks about on every run).

**Why.** Dependabot opened the three on 2026-10-14; each was to land only
after the full check. The tools and backend bumps passed here, and Rick
merged their pull requests on GitHub while the frontend one ran (#21, #22,
then `dev` into `main` as #24). The frontend bump failed one test in CI and
here alike; the cause was pinned to axe-core 4.14 by running the same test
with 4.13 swapped in, and fixed in the app rather than in the test, since a
screen reader that reads the way axe does would hear "button" and nothing
else.

**Functional impact.** None visible. The live API runs on Next 16.4 since
Rick's merge (its health check answers as before, every security header in
place). On `dev`, waiting for a push: the three Close buttons announce
"Close", "Close menu" and "Close the book" to whatever assistive technology
reads them, and the test runs are quieter.

**Tested.** Each bump: `npm run check` of both apps against the Docker
Postgres at V13 (frontend 982 tests in 86 files, coverage 97.74 / 92.37 /
97.69 / 98.79; backend 1150 tests in 109 files, 99.95 / 99.35 / 100 / 100),
Prettier's check over the repo, the Next 16.4 production build. The frontend
bump also ran the Chromium journeys on Playwright 1.64: 116 passed, 4
skipped by design, 2 desktop corkboard drag journeys failed under fourteen
workers and passed rerun alone, as in the step 33 run. Not done: the Firefox
and WebKit run in Docker (no journey changed; the image for 1.64 exists and
`tools/browsers` picks it by itself).

**Later the same evening.** Dependabot ran again at 21:17 UTC with a fresh
backend group (Next 16.4.2, React 19.3.1, Zod 4.6.7, Vitest and its coverage
5.0.5, typescript-eslint 8.71.2), which Rick merged into `dev` as PR #25, and
a twelve-update frontend group in place of #23, which it closed. This
checkout took his `dev` in (`290b551`) and ran the backend's build and check
on that tip: green (`next build` on 16.4.2, 1150 tests in 109 files, coverage 99.95 / 99.35 / 100 / 100, unchanged). Then, at 22:26, Rick merged `dev` into `main` (PR #27, `6c78a95`) and
Dependabot's frontend group, by then nine updates (PR #28, `d44494a`: React and react-dom 19.3.1, @axe-core/playwright 4.14.0, Playwright 1.64.1, Vitest and its coverage 5.0.5, jsdom 30.1.3, marked 18.1.1, typescript-eslint 8.71.2), into `dev`, both on CI's word. Vercel serves a new bundle (`index-DmDQ3jpi.js`, where the step 33 one was `index-BVIURl4O.js`) that carries the menu sheet's `aria-label`, and the API's cheap health check answers 200 in 0.2 s. The nine updates are on `dev` unchecked here; the session open for them
runs the full check and the journeys on that tip.

## 2026-10-19 · Steps 31 to 33 are live

**What changed.** Nothing new was written; what was on `dev` went live.
The session opened with this summary, Rick said "those steps are fine go
ahead", and the four steps ran: V12 and V13 to Neon, `dev` merged into
`main` and pushed, the live site checked, these notes.

**Where.** Neon's `booklife` database (Flyway from the Docker image, with
the runner rebuilt in the session scratchpad: `info`, `migrate`,
`validate`); `main` on GitHub (`21da2ce`, a merge commit made here with
git rather than a pull request); the live API on Render and the website on
Vercel, which both redeployed from `main`.

**Why.** The code on `dev` reads V12's columns, so the migrations had to
reach Neon before `main` could deploy it, in that order: Neon first
(17:55 UTC), the merge pushed about five minutes later (18:01 UTC).

**Functional impact.** Everything in the three 2026-10-18 entries below is
now on the live site: the Characters page with sketches and the Start a
Sketch form, every profile's Sketch and Story picker, the question asked
when a story is deleted, the lighter health check, the longer wait for a
sleeping Neon, invite pruning at sign-in, and the "Words Never Saved"
safety net on the writing pages. Neon should now sleep between visits as
the free tier intends, so the first request after a quiet spell may take a
few seconds.

**Tested.** Flyway `info` before (1 to 11 Success, 12 and 13 Pending),
`migrate` (two migrations in 0.8 s, now at v13), `validate` (13
validated). The live deep health check said 13 before the merge (old code,
new schema) and after. Two minutes after the push: the cheap health check
answered "not asked" for the database (step 33's code on Render),
`/api/characters` answered 401 where it had answered 404, and Vercel served
`index-BVIURl4O.js`, the same name as a local build of `main`. Not done:
the live Characters page signed in, which needs Rick's account.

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
