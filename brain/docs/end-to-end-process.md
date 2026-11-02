# End-to-end process

The whole journey, from "it runs on my PC" to "it's live on the internet and
the website talks to the backend", as an ordered checklist. Each step links
to the guide with the details.

**Phase labels:**

- **Phase 1** is now: a polished static website, plus the backend and
  database running locally.
- **Phase 2** is now: the writing tools, one at a time. My Stories, Characters,
  the book editor, Worldbuilding, Goals, the Notebook and Art Grab are built.
- **Phase 3** is later: hosting on a domain, sign-in, more than one writer.
- **Go-live** steps (hosted database, hosted backend) happen whenever you're
  ready to put data features online, usually alongside phase 3.

**Status (2026-10-19):** phase 1 and phase 2 steps 12 to 18 are built (every
tool in the workshop), and so is phase 3's sign-in for the owner and family
(step 22), all of it live: Neon is at V13 and `main` has everything up to
build log step 33. The website at https://booklife-webapp.vercel.app talks
to the API on Render (`https://booklife-api.onrender.com`), which talks to
the Neon database. The code is on GitHub with CI on every push. Beyond this
list, step 27 (a manuscript downloaded as a .txt or .md file) is live
too (PR #15), and so is step 28 (the binder and the corkboard, after
Scrivener; PR #16). Step 29 (a scene's status, V11) and step 30 are live
(PRs #19, #20). Steps 31 and 32 (characters of their own and the sketch; a
deleted story asks about its cast; migrations V12 and V13) and step 33
(lighter on the database) went live on 2026-10-19: V12 then V13 on Neon
first, then `dev` merged into `main` from Rick's PC (`21da2ce`). Dependabot's
bumps of 2026-10-14 followed on 2026-10-19: Prettier 3.9.10 and Next 16.4 are
live (PRs #21, #22, #24); the frontend's (Playwright 1.64, Vite 7.3.7,
axe-core 4.14) went live in PR #27 with the close buttons it made axe name
properly, and Dependabot's nine frontend updates of 2026-10-19 (PR #28)
followed on 2026-10-21, merged into `main` from this PC (`5d690d7`) together
with the setup guide. The
running summary for Rick is [../summary.md](../summary.md).

---

## Phase 1: build it and run it locally

- [x] **1. Install the prerequisites:** Node.js 20.19+ (24 LTS recommended),
      Git, and Docker Desktop. No Java.
- [x] **2. Install the packages and start everything:** `npm install`,
      `npm run setup`, create `backend/.env.local`, run `npm run db:up`, then
      `npm run dev:backend` and `npm run dev:frontend`.
      → [local-development.md](local-development.md)
- [x] **3. Check it:**
  - http://localhost:5174 shows the site.
  - http://localhost:8457/api/health?database=true shows `"status": "ok"` and
    the latest `"schemaVersion"` (every migration applied). Without
    `?database=true` the check never touches the database.
  - `npm run check` passes in both apps.
- [x] **4. Commit on `dev`.** Done through step 6 (the frontend, the
      backend, migration V1), each step verified before its commit.

### Optional: polish the look with Claude Design

> **Optional and token-heavy.** Claude Design uses far more of your Claude
> usage than normal requests. Use it for one or two big visual passes, not
> small tweaks. Read
> [../architecture/claude-design.md](../architecture/claude-design.md) first.

*Not needed so far: the look was built in code and iterated in the browser
with Rick (butterfly garden → painted forest → photographs). Reconsider
when the tools' own screens need designing.*

- [ ] **5. Design pass.** In the Claude desktop app, open the **Design** tab
      and describe BookLife with real content. Paste in the tool names and
      taglines from `frontend/src/content/site.ts`, and say what you want.
      Batch your feedback into a few big rounds.
- [ ] **6. Export the handoff folder** and put it in the repo as
      `design-handoff/` (at the top level, next to `frontend/`).
- [ ] **7. Implement it.** In Claude Code, say: *"Implement the design in
      design-handoff/ across the site. Keep the existing routing
      (frontend/src/router.tsx) and the content config file
      (frontend/src/content/site.ts), and only change the look."* Most
      visual changes should land in `src/styles/tokens.css` and the
      `*.module.css` files.
- [ ] **8. Recheck** with `npm run check`, then look at it on a phone-sized
      window.

### Put it online (the website only)

- [x] **9. Create a GitHub repository** and push. Done 2026-10-03:
      `traveller66/booklife-webapp`, private, `main` and `dev` pushed.
- [x] **10. CI on every push.** `.github/workflows/ci.yml`: format,
      frontend, backend with a real Postgres, migrations, dependency audit,
      secret and code scanning.
      → [github-actions-vercel.md](github-actions-vercel.md)
- [x] **11. Deploy the website to Vercel.** Done 2026-10-03: imported with
      Root Directory = `frontend`; every push to `main` redeploys. Verified
      from outside with curl and the Playwright journeys (build log, step 10).
      → [vercel-hosting.md](vercel-hosting.md)

🎉 End of phase 1: the site is live at `https://<project>.vercel.app`, and
the backend and database run on your PC.

---

## Phase 2: the writing tools (now)

Each tool follows the same shape: a migration if it needs new tables, a
feature folder in the backend (schemas, repository, service, route, each
tested), a page in the frontend that replaces the placeholder at the same
address, and a build-log section. Suggested order, by how much each
unlocks:

- [x] **12. My Stories:** list, create, open, rename, archive, delete. Done
      2026-10-04: migration V2, the first `features/stories` folder, the
      routes, the shelf and story pages, the first `fetch`. Build log,
      step 12.
- [x] **13. Characters:** done 2026-10-04 in two parts. 13a, profiles under a
      story (no migration; the first nested feature folder, the cast on the
      story page, a profile page, `/characters` as the way in). 13b, the
      relationship map (migration V3 `character_relationships`, ties made on
      a profile, a plain-SVG map on the story page). Build log, steps 13a
      and 13b. Step 31 (2026-10-18, V12) made characters a thing of their
      own: `/characters` lists everyone, a sketch is a character idea with no
      story, every profile has the seven sketch prompts and a story picker.
- [x] **14. The book editor:** done 2026-10-04 in three parts, on Rick's
      direction that the editor is the heart of the app. 14a, migration V4
      (`chapters`, `scenes` with a generated word count, `stories.target_words`)
      and the manuscript API. 14b, `/stories/:id` as the editor: overview,
      manuscript (chapters and scenes, reordered with buttons), a writing
      page that saves by itself, and the outline. 14c, migration V5
      (`story_beats`) and the beat sheet: fifteen beats in three acts with
      explanations and examples on hover, the writer's notes, and a check of
      where each beat's scene falls. Build log, step 14.
- [x] **15. Worldbuilding:** done 2026-10-05 in three parts. 15a, migration
      V6 (a parent in the same world, no loops, the kinds settled) and the
      `worlds` and `world-entries` features. 15b, `/worlds`, a world's page
      with its entries as a tree, an entry's page, and The World on a
      story's overview. 15c, V6 on Neon, live. Build log, step 15. Maps are
      words; since step 18 an entry can show a picture from Art Grab.
- [x] **16. Goals:** done 2026-10-05 in three parts. 16a,
      migration V7 (`writing_days`, filled by a trigger on `scenes` with the
      words each save adds, on the writer's own day; the account's zone and
      targets) and the `goals` feature. 16b, `/goals`: today, the week, the
      streak, thirty days as a chart, the targets. 16c, V7 on Neon first, then
      `main`, live. Build log, step 16.
- [x] **17. Notebook** (done 2026-10-05: 17b migration V8 and the
      `notes` feature, 17c `/notebook`, a note's page, Jot in the header;
      17d, V8 on Neon first, then `main`, live) and
      **Art Grab**, step 18 (2026-10-05): 18a migration V9 (`art_files`
      beside `art_assets`, pictures kept in Postgres), sharp and the API;
      18b `/art`, a picture's page, the picture book, pictures on a
      story, a character and a world entry; 18c notes; live with sign-in
      on 2026-10-05 (V9 and V10 on Neon). Build log, step 18. Rhyme
      Helper was planned here and taken out of the app on 2026-10-05 at
      Rick's request (decision log).
- [x] **The manuscript as a file** (step 27, 2026-10-06, beyond the
      original list): the Manuscript view downloads the whole book as plain
      text or Markdown, made in the browser from one new read. No
      migration. Build log, step 27.
- [x] **The binder and the corkboard** (step 28, 2026-10-06, at Rick's
      request, after Scrivener): the book's chapters and scenes down the
      left of the editor (a drawer on a phone), and the outline turned into a
      corkboard of index cards, dragged by mouse, finger or keyboard, by
      chapter or a row per point of view. No migration. Build log, step 28.
- [x] **A scene's status, and a chapter read as one** (step 29,
      2026-10-06, at Rick's request, the rest of the Scrivener list): a
      status (to do … done) stamped on each corkboard card, migration V11;
      and a chapter's scenes on one page, each saving itself. Build log,
      step 29.
- [x] **Firefox and Safari** (step 30, 2026-10-07): every journey in
      Firefox and WebKit from Docker (`npm run e2e:browsers`); the beat
      sheet's explanation kept on an iPhone's screen and the corkboard's
      autoscroll working there. No migration. Build log, step 30.
- [x] **17. Connect the website to the backend** as each tool lands. Done
      with step 12: `frontend/src/lib/api.ts` is the one door, the Vite dev
      server forwards `/api/...` to the backend, and the phase 1 test that
      forbade network calls was retired on purpose and replaced by two
      stricter ones. The live site reached a backend once steps 18 to 20
      hosted one; until then its Stories page showed an "out of reach"
      notice.

## Go-live: hosted database and backend (with phase 3)

- [x] **18. Create a hosted Postgres** (Neon recommended) and **run Flyway
      against it**. Done 2026-10-04: Neon project `booklife`, Postgres 17,
      `us-east-2`, migrated to V5; started empty by choice (no `pg_dump`).
      → [database-migrations.md](database-migrations.md)
- [x] **19. Deploy the backend** (Render free recommended). Set its
      environment variables. Done 2026-10-04: `booklife-api` on Render, Ohio,
      free instance, from `main`; `NODE_ENV`, `NODE_VERSION`, `DATABASE_URL`
      (Neon pooled) and `CORS_ALLOWED_ORIGINS` set in its dashboard.
      → [backend-hosting-options.md](backend-hosting-options.md)
- [x] **20. Connect the website to the hosted backend** with a Vercel
      rewrite of `/api/*` to the backend address. Done 2026-10-04 in
      `frontend/vercel.json`, with the "out of reach" notice retrying once
      by itself while Render wakes.
- [x] **21. Check it end to end.** Done 2026-10-04 (see build log, step 20). The live site's `/api/health` returns
      `"ok"` with the expected `schemaVersion`, and a story saved on the
      live site is in Neon.

## Phase 3: a home of its own (later)

- [x] **22. Sign-in:** done 2026-10-05 (build log, step 23). 23a
      migration V10 (emails, scrypt passwords, an owner, `sessions`,
      `invites`), the `auth` and `family` features, every route keyed by
      the session; 23b Sign In, Join, Reset and the owner's Family page.
      The first registration claims the seeded writer; family members join
      by an invite link the owner sends. 23c live: `main` merged (PR #10),
      V9 and V10 on Neon, and Rick claimed the live workshop and his local
      one. Step 24 added an eye to show a password while typing it.
- [ ] **23. Optional custom domain** (about $10–15 a year): see the end of
      [vercel-hosting.md](vercel-hosting.md).
- [ ] **24. Donations, if ever:** a link to a free donation page on a
      Support page; no money handled by BookLife itself. Vercel Hobby
      counts donations as non-commercial.

---

### Where everything costs $0 (and where it doesn't)

| Piece | Cost |
| --- | --- |
| GitHub repo + Actions | Free (private repos: 2,000 CI minutes a month) |
| Vercel Hobby (website) | Free; non-commercial, donations allowed |
| Render free (backend) | Free; sleeps when idle |
| Neon free (database) | Free; 0.5 GB |
| Pictures (Art Grab) | Free: kept in Neon's 0.5 GB, beside the writing |
| Docker Desktop | Free for personal use |
| **Custom domain** | **~$10–15 a year:** the only paid item, and optional |
