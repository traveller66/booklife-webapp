# 2026-11-03 · A Birthday Greeting for Natahlia (Step 35)

**Where it started:** Rick, on the day itself: "can we make a big pop up
that says 'happy birthday Natahlia! your parents love you!!!' with screen
confetti and noise? i want it to pop up only for natahlia (…) on nov 3 every
year everytime she logs in and every 30 mins she is logged in." The plan was
presented first and Rick said "Go".

## Done

- **Content** (`frontend/src/content/site.ts`): `celebrations`, a list of
  birthdays, each by a SHA-256 fingerprint of the sign-in email, the month
  and day, a heading and a line; Natahlia's is the one entry ("Happy
  Birthday, Natahlia!" / "Your parents love you!!!"). `greeting.close` is
  "Hooray!". The address Rick gave in chat was hashed in Node for the
  content and appears nowhere in the code but the journey.
- **Pure logic:** `lib/celebrations.ts` (the fingerprint by WebCrypto, the
  look-up by the device's date, the half-hour), `lib/confetti.ts` (cannons,
  pieces, gravity and air, the drawing on a `Paper`), `lib/fanfare.ts` (the
  tune as notes, the pop from noise, the Web Audio graph, a stop).
- **The greeting** (`components/BirthdayGreeting.tsx` and its CSS module,
  held by `AppShell.tsx`): looks up the signed-in account at sign-in and
  every half hour; each showing a fresh full-screen `<dialog>` with the card
  in the middle, the canvas behind it, a volley from both corners at once
  and a smaller one every 1.5 s; the sound now, or at the first click or key
  when the browser holds it back; signing out ends it, tune and all.
- **Tests:** `celebrations.test.ts`, `confetti.test.ts`, `fanfare.test.ts`
  (a stand-in AudioContext records the graph), `BirthdayGreeting.test.tsx`
  (the content stood in for with a birthday of its own, Sam, so no real
  address is in the unit tests; the sound stood in for; fake Date and
  setInterval only, so Testing Library's waits still work; the confetti
  with a recorder for a canvas and frames run by hand), the headings test
  over the new heading, and `e2e/birthday.spec.ts` (two Chromium journeys
  with Playwright's clock on 3 November 2026, under the live policy).
- **Notes:** build log step 35 with the flow and the security table, the
  decision log, the summary's entry and state block, the overview's line,
  `references/happy-birthday.md` and its row, this file.
- Committed on Rick's "Commit the working tree changes with a sensible message": `8e3a8d9` on `dev`, code and notes together. Pushed on his "push" (`c39cbca..8e3a8d9`). On "deploy it", `main` was reset to Rick's `c1fc43d` (his PR #31 of earlier today, `dev` with step 34, which local `main` had lagged), `dev` merged in (`0750200`) and pushed. Vercel after the push: serves `index-Cbnd2QSQ.js` within a few minutes, the same bundle the local build made, with the fingerprint in it and no address. Then this note's update as a notes commit on `dev`.

## Decided

- The content holds a fingerprint of the email, never the email: the
  site's JavaScript is public. A test holds the list to never containing
  `@`. The repository is private, so the journey may use the address.
- Confetti by hand on a canvas (the way Tesni is done), not canvas-confetti:
  the library makes a worker from a `blob:` address the policy refuses.
- The sound is synthesised: a noise pop and Happy Birthday from triangle
  oscillators. The melody is public domain (the reference file says how
  that was checked). No audio file ships.
- The tune plays on after Hooray (if the browser held the sound back,
  Hooray is the click that starts it); signing out stops it.
- A frame counts for 50 ms at most, so a tab back from the background
  resumes rather than jumps; the volley test runs 94 frames of 16 ms.
- The day is the device's own date, the same today the goals count.

## Verified

- Frontend `npm run check`: typecheck, lint, 1,080 tests in 94 files,
  coverage 97.74 / 92.39 / 97.52 / 98.77, no React warning. The backend is
  untouched and its check was not run.
- Chromium journeys, production build, phone and desktop:
  `birthday.spec.ts` with `journeys.spec.ts` and `auth.spec.ts`, 32
  passed, 3 skipped by design, 1 failed (the journey's own: on a phone Sign
  out is in the menu sheet; it now waits for Jot), then the birthday spec
  4 of 4 on the rerun. The birthday journey runs under the live site's
  policy and watches the console, so nothing the page does is refused.
- By hand in the browser pane, against a real backend: Docker Desktop was
  off and was started; `booklife_smoke` was created in the local
  container and migrated to V13; a backend on 8457 with that
  `DATABASE_URL` and a frontend on 5175 (Rick's own servers were not
  running); the set-up form registered a test Natahlia with her address
  (the fixture password), and the shelf came up with the card, the words
  and the confetti, no console error; Hooray! closed it; the home page,
  arrived at signed in, showed it again. The servers were stopped and the
  database dropped after.

## Not verified

- The sound by ear: no session can hear the browser pane. The Web Audio
  graph is tested with a stand-in context, the journey builds the real one
  with no error, and the autoplay rule (play at once after a click or key,
  else at the first) is tested on the component; how it sounds is for Rick.
- The half-hour return against a real clock (the tests fake it); a tab
  left open over midnight into the 3rd; Firefox and WebKit; a real phone;
  the live site by hand, signed in (deployed: Vercel serves `index-Cbnd2QSQ.js` within a few minutes, the same bundle the local build made, with the fingerprint in it and no address; the API's shallow health answered 200 in a quarter of a second after the merge).
- Natahlia's own browser: the fingerprint was computed from the address
  Rick gave; the journey and the browser check both used that address and
  matched, so a typo would have shown.

## Open / next

- Commit on Rick's word, then `dev` into `main` (he merges on GitHub) and
  Vercel: the greeting reaches Natahlia only once `main` is deployed, and
  today is the day. No backend change, no migration, nothing for Render or
  Neon.
- If the family's other birthdays are wanted, each is one more entry in
  `celebrations` with the fingerprint made the same way
  (`node -e` with `crypto.createHash('sha256')` over the lower-cased
  address). If birthdays should become the owner's to set on the Family
  page, that is a column on `accounts` and a form: the rejected option in
  the decision log, kept for then.
