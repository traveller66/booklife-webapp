# 2026-10-20 · A Setup Guide for a Second Person

**Where it started:** a side session started by the SpaceLife session that
had just written that app's setup guide for Rick's daughter; Rick asked for
the same thing for BookLife, in a new session.

## Done

- **`brain/docs/setup-guide.md`** (new, commit `b9895ff`): twelve sections, the same shape as
  SpaceLife's `brain/docs/setup-guide.md`, every fact adapted to BookLife.
  What you are setting up (with a Mermaid diagram of the three pieces on the
  PC and the four services on the internet); the accounts, with each one's
  age rule and where it was read; the four programs with a check table; the
  code (invitation, fork with `dev` copied, clone, `upstream`,
  `npm install` and `npm run setup`); the database (thirteen migrations,
  port 5434 and why); the settings file (three variables, no secret to
  make); the first start, the health page and "Make This Workshop Yours";
  "nothing to load" (the first story, the Family page); the daily restart
  and pulling the parent's `dev`; hosting on her own Neon, Render and
  Vercel, naming the two files a fork must change (`frontend/vercel.json`
  and `frontend/src/test/security.test.ts`); a troubleshooting table; a
  glossary; a sources paragraph.
- **The Claude doc "BookLife Setup Guide"**, the same content, filled one
  section at a time with a drawn diagram in section 1 (the three pieces on
  the PC in a tinted box, the four internet services in a dashed one,
  arrows for pages, `/api`, SQL, deploys, and the phone's route to the live
  site).
- **Links:** a row in the README's guide list; a pointer under
  `local-development.md`'s opening paragraph.
- **Notes:** this file; the summary's entry and state block; a build-log
  subsection; a decision-log entry.

- **Later, on Rick's "push merge and deploy":** `dev` merged into `main`
  from this PC (`5d690d7`) and pushed; Vercel served `index-CjvF2VNv.js`,
  the name of a local build of the merged tree, a minute after the push;
  the API's health answered 200 at V13. The first merge was refused as
  non-fast-forward (local `main` was two of Rick's GitHub merges behind,
  at `21da2ce`): reset to `origin/main`, merged again, nothing lost. Rick
  then asked for a list of what changed in the Characters section (steps
  31 and 32), given in chat from the build log, and "save for the night":
  this commit.

## Decided

- Fork, then clone the fork, as for SpaceLife: her pushes stay in her
  repository, and the hosts can only attach to a repository she owns. The
  repository is private, so the collaborator invitation is step one.
- Headings in title case (Rick's rule of 2026-10-04); the SpaceLife guide
  uses sentence case, and this one does not copy that.
- The guide lives in `brain/docs/`, not a root `docs/` (decision log,
  2026-10-03), and is kept in two places like the command reference.
- The hosting section sets `CORS_ALLOWED_ORIGINS` on Render as the notes do,
  while saying the rewrite makes it a second lock rather than the door.
- Section 8 says plainly that BookLife has no data-loading step, rather
  than inventing one.

## Verified

- Every command and setting checked against the file it comes from:
  `package.json` (root, `frontend/`, `backend/`), `docker-compose.yml`,
  `backend/.env.example`, `backend/src/server/config/env.ts` (the default
  CORS origin and rate limit), `frontend/vite.config.ts` (port 5174, the
  `/api` proxy), `frontend/vercel.json` and the test that pins its rewrite,
  `backend/src/app/api/health/route.ts`, `.github/workflows/ci.yml`,
  `.nvmrc`, the thirteen files in `backend/db/migration`, the sign-in page
  and copy (`SignInPage.tsx`, `site.ts`: "Make This Workshop Yours", "Your
  name", the 10-character password, "Signed in as", the Family page's
  wording, "The Workshop Is Out of Reach", "Not saved yet…", "This Link
  Will Not Work"), `auth.schemas.ts` (`PASSWORD_MIN` 10), `lib/auth.ts`
  (`/stories` after sign-in).
- `https://api.github.com/repos/traveller66/booklife-webapp` answers 404
  unauthenticated: private.
- Outside facts read on 2026-10-20: GitHub's Terms of Service (B.3, 13 or
  older); Vercel's terms ("Age and Eligibility", 16); Render's terms (read
  in the browser pane, since a plain fetch returns only its menus: section
  1, under 16 prohibited, last modified 2026-07-10); Neon's terms page (no
  minimum age stated, both halves of the page read); Docker Desktop's
  licence page (free for personal use, education, non-commercial open
  source, small businesses); nodejs.org's release list (24 and 22 LTS, 26
  Current; this PC runs 26.10.0). Hosting limits from
  `references/free-tier-limits.md`, not re-fetched.
- `*.md` is in `.prettierignore` and CI skips `brain/**` and `*.md`, so no
  check runs on this commit; nothing outside notes changed.

## Not verified

- The guide was not followed on a fresh machine: no fork was made, no
  account created, no install run. Rick's daughter's run is the test.
- The fork dialog's "Copy the main branch only" wording and the collaborator
  flow are from the SpaceLife guide, not re-read on GitHub today.
- Whether Neon's current connection string still carries
  `&channel_binding=require`, and whether pg would mind it; the guide says
  to delete it, which is harmless either way.
- The Mermaid diagram was not rendered; the drawn one in the Claude doc was
  looked at as a screenshot.

## Open / next

- Rick: invite his daughter as a collaborator (section 4, step 1), then
  hand her the doc or the file.
- When she reaches section 10, the Render service name she picks goes into
  the two files the guide names; nothing else in the code changes.
- `dev` is one notes commit ahead of `main`; nothing waits on Neon.
- Before any merge made from this PC: `git reset --hard origin/main` on
  `main` first, since Rick merges on GitHub and the local branch lags.
