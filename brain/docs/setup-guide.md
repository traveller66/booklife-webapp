# BookLife Setup Guide

How to run BookLife on your own computer, with your own accounts, starting
from nothing: the accounts to create, the programs to install, the code, the
database, the settings file, the first start, and (optionally) putting it on
the internet. Written 2026-10-20 for a second person running their own fork;
all commands are PowerShell on Windows. Also kept as a Claude doc, "BookLife
Setup Guide".

The shorter version for people who already know the tools is
[local-development.md](local-development.md).

---

## 1. What You Are Setting Up

BookLife is a writer's workshop: a website where you keep your stories, their
chapters and scenes, your characters, the worlds they live in, your notes,
your pictures and your writing goals, and where you write the book itself.
The copy you will run lives entirely on your own computer, keeps everything
in a database on that computer, and opens in your browser at
http://localhost:5174. Nothing you write leaves your PC, and BookLife never
calls an AI service.

"Running it" means keeping three programs going at the same time: a
**database** (Postgres, inside Docker) that stores your writing, a
**backend** (the API) that reads and writes that database and handles
signing in, and a **frontend** (the website) that draws everything in your
browser. There is no fourth piece on the internet: BookLife needs no outside
service to run at home. The three hosting services in section 10 are
optional, for a copy that lives on the internet.

```mermaid
flowchart LR
    subgraph PC["Your computer (sections 3 to 9)"]
        B["Your browser<br/>shows the pages at localhost:5174"] -- "pages" --> F["Frontend<br/>the website: React + Vite, port 5174"]
        F -- "/api requests" --> K["Backend<br/>the API: Next.js, port 8457"]
        K -- "SQL" --> D["Database<br/>your writing: Postgres 17 in Docker, port 5434"]
    end
    subgraph NET["On the internet, only if you do section 10"]
        G["GitHub<br/>your fork holds the code"] -- "deploys" --> V["Vercel<br/>the website, free Hobby plan"]
        G -- "deploys" --> R["Render<br/>the API, free, sleeps when idle"]
        V -- "/api requests" --> R
        R -- "SQL" --> N["Neon<br/>your writing: Postgres 17, 0.5 GB free"]
    end
    B -. "the live site, from any phone" .-> V
```

Your browser only ever talks to the frontend; the frontend hands every `/api`
request to the backend; and the backend is the only piece that reads the
database. The fonts and the forest photographs ship with the website, so once
everything is installed it works with no internet connection at all.

The whole setup takes about an hour the first time, most of it waiting for
downloads. After that, starting the app takes about two minutes (section 9).
Follow the sections in order; each one ends with a way to check it worked
before you move on.

**Check:** you can name the three pieces and say which one your browser talks
to (the frontend) and which one keeps your writing (the database).

## 2. Accounts You Need

One account is needed to run BookLife on your computer, and three more only
if you later put it on the internet. All four are free and none asks for a
credit card. BookLife's own sign-in (section 7) is not an account with
anyone: it is a name, an email and a password kept in your own database, and
nothing is sent anywhere.

| Account | What BookLife uses it for | Sign up at | Needed by | Age rule |
| --- | --- | --- | --- | --- |
| GitHub | Holds the code. Your own copy (your fork) lives here, and the three hosting services below sign in through it. | https://github.com/signup | Section 4 | 13 or older ([GitHub Terms of Service](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service), section B.3, read 2026-10-20) |
| Neon | A free Postgres database on the internet. | https://neon.tech | Section 10 only | No minimum age on its [terms page](https://neon.com/terms-of-service) (read 2026-10-20) |
| Render | Runs the backend on the internet. | https://render.com | Section 10 only | 16 or older ([Render Terms of Service](https://render.com/terms), section 1 "Eligibility", last modified 2026-07-10, read 2026-10-20) |
| Vercel | Serves the website on the internet. | https://vercel.com/signup | Section 10 only | 16 or older ([Vercel Terms of Service](https://vercel.com/legal/terms), "Age and Eligibility", read 2026-10-20) |

Use the same email address for all of them and keep a note of which email
that was. You do **not** need a Docker account or an npm account, even though
both programs will offer you one, and there is no third-party app to register
anywhere: BookLife signs people in by itself, with no outside login service.

**If you are under 16**, Render and Vercel are closed to you for now, so
section 10 waits; everything up to section 9 needs only GitHub, which asks
for 13. The hosting services are all free plans with limits that suit one
writer (section 10 lists them, from
[free-tier-limits.md](../references/free-tier-limits.md)).

**Check:** you can sign in at https://github.com and see your username when
you click your picture at the top right.

## 3. Programs to Install on Your Computer

You need four programs: Git, Node.js, Docker Desktop and Visual Studio Code.
Install them in this order, accept the default options unless a step says
otherwise, and after each one open a **new** PowerShell window to check it
(an old window does not know about a program installed after it was opened).
To open PowerShell: press the Windows key, type `powershell`, press Enter.

1. **Git** keeps track of the code and talks to GitHub. Download it from
   https://git-scm.com/download/win and run the installer. Then tell Git who
   you are, using the same email as your GitHub account:

   ```powershell
   git config --global user.name "Your Name"
   git config --global user.email "you@example.com"
   ```

2. **Node.js** runs the frontend and the backend. Download the **LTS**
   version from https://nodejs.org: on 2026-10-20 that is version 24, which
   is what BookLife's checks on GitHub use (`.nvmrc`); anything from 20.19
   up works (`engines` in both `package.json` files), and your parent's PC
   runs 26. The installer also installs `npm`, which downloads the libraries
   the project uses.

3. **Docker Desktop** runs the database. Download it from
   https://www.docker.com/products/docker-desktop/ and run the installer. It
   will turn on a Windows feature called WSL 2 and ask you to **restart the
   computer**; do that. After the restart, open Docker Desktop from the Start
   menu. You can skip signing in: a Docker account is not needed. Wait until
   the bottom-left corner says **Engine running**. Docker Desktop has to be
   open every time you run BookLife. It is free for personal use and
   education, by Docker's own licence page (read 2026-10-20, linked in
   section 12).

4. **Visual Studio Code** (VS Code) is the editor. Download it from
   https://code.visualstudio.com. It is optional but strongly recommended,
   because its built-in terminal (View, Terminal) lets you run the backend
   and the frontend side by side in one window.

Check all four in a new PowerShell window:

| Program | Type this | You should see |
| --- | --- | --- |
| Git | `git --version` | `git version 2.` followed by more numbers |
| Node.js | `node -v` | `v24.` or higher |
| npm | `npm -v` | a version number such as `11.` |
| Docker | `docker --version` | `Docker version` followed by numbers |
| Docker Compose | `docker compose version` | `Docker Compose version v2.` or higher |

If any line says the command is "not recognized", the install did not finish
or the window is old: close PowerShell, open a new one and try again, then
reinstall if it still fails.

One more thing to fix once, only if it happens: when PowerShell answers an
`npm` command with **"running scripts is disabled on this system"**, run this
and try again:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

**Check:** all five lines of the table answer with a version number, in a
PowerShell window you opened after the last install.

## 4. Get the Code onto Your Computer

Fork the repository, then clone your fork. A **fork** is your own copy of
BookLife under your GitHub account: you can change it, push to it and connect
your own hosting accounts to it, and nothing you do touches your parent's
copy. A plain **clone** of your parent's repository would run just as well,
but every change you pushed would land in their repository, and the hosting
services in section 10 can only be connected to a repository you own. So the
answer to "clone or fork?" is both: fork on GitHub, then clone the fork to
your computer.

1. **Get invited.** The repository is private (GitHub's public API answers
   "not found" for it, checked 2026-10-20), so GitHub hides it from you until
   the owner invites you. Your parent opens
   https://github.com/traveller66/booklife-webapp, goes to **Settings**, then
   **Collaborators**, clicks **Add people** and types your GitHub username.
   You get an email and a notification on GitHub: click **Accept
   invitation**.

2. **Fork it.** Open https://github.com/traveller66/booklife-webapp and click
   **Fork** near the top right. Keep the name `booklife-webapp`. **Untick
   "Copy the main branch only"**, because the work happens on a branch called
   `dev` and you want that one too. Click **Create fork**. Your copy is now
   at `https://github.com/<your-username>/booklife-webapp`, and it is private
   like the original.

3. **Clone your fork.** In PowerShell, with your own username in place of
   `<your-username>` (skip the `mkdir` line if `C:\workspace` already
   exists):

   ```powershell
   mkdir C:\workspace
   cd C:\workspace
   git clone https://github.com/<your-username>/booklife-webapp.git
   cd booklife-webapp
   ```

   A browser window opens asking you to sign in to GitHub. That happens once;
   Git remembers you afterwards. Use `C:\workspace` as the folder: the
   project's other notes assume that path.

4. **Switch to the `dev` branch.** All work happens on `dev`; `main` only
   gets a merge of `dev` once things are stable, and `main` is what the live
   site runs.

   ```powershell
   git checkout dev
   ```

5. **Link your parent's repository as "upstream"** so you can pull their
   newer changes later:

   ```powershell
   git remote add upstream https://github.com/traveller66/booklife-webapp.git
   ```

   When you want their latest work: `git fetch upstream` and then
   `git merge upstream/dev` (section 9).

6. **Download the project's libraries.** The first command installs the two
   tools the repo's root uses (Prettier, the formatter, and the picture
   shrinker); the second runs `npm install` in both the `frontend` and
   `backend` folders. Together they take a few minutes the first time:

   ```powershell
   npm install
   npm run setup
   ```

   The versions come from the committed `package-lock.json` files, so your
   computer builds the same thing as your parent's and as GitHub's checks.

**Check:** `git status` should answer `On branch dev` and `nothing to commit,
working tree clean`, and the folder should contain `frontend`, `backend` and
`brain`. If `npm run setup` ends with a red `ERR!`, read the last few lines:
a missing internet connection and a Node.js that is too old are the usual
causes.

## 5. Start the Database

The database is Postgres (version 17) running inside Docker, and a tool
called Flyway builds its tables. You never install Postgres itself: Docker
downloads a ready-made copy and runs it in a "container", a small sealed box
with everything the program needs. The file `docker-compose.yml` in the repo
describes two containers: **db**, which is Postgres and keeps running, and
**flyway**, which starts after it, applies the thirteen SQL files in
`backend\db\migration` (V1 makes the first seven tables, V4 the chapters and
scenes, V10 the sign-in tables, V13 is the newest) and then stops. Those
files are called **migrations**: numbered steps that build the database
structure, applied in order, and Flyway remembers which ones it has already
done.

1. Open **Docker Desktop** and wait until it says **Engine running**.

2. In PowerShell, inside `C:\workspace\booklife-webapp`, run:

   ```powershell
   npm run db:up
   ```

   The first time, Docker downloads Postgres and Flyway (a few hundred
   megabytes), so it takes a minute or two. Later starts take seconds.

3. Check what Flyway did:

   ```powershell
   npm run db:logs
   ```

   Look for a line ending `Successfully applied 13 migrations to schema
   "public", now at version v13`. Then `docker compose ps` should list
   `booklife-db-1` as `running (healthy)` with `0.0.0.0:5434->5432/tcp`.

**About the port.** The database listens on port 5434 of your computer, not
Postgres's usual 5432. That is on purpose: on your parent's PC a Windows
Postgres owns 5432 and SpaceLife's database owns 5433, and 5434 is written
into BookLife's settings, so keep it. If `npm run db:up` fails with **"port
is already allocated"**, something else on your computer is using 5434.
Create a file named `.env` in the repo folder containing one line,
`POSTGRES_PORT=5435`, run `npm run db:up` again, and use 5435 in the next
section.

Useful later:

| Command | What it does |
| --- | --- |
| `npm run db:down` | Stops the database. Your data is kept for next time. |
| `npm run db:info` | Lists the migrations and whether each has been applied. |
| `npm run db:psql` | Opens a SQL prompt inside the database. `\dt` lists the tables, `\q` quits. |
| `docker compose down -v` | Stops the database **and erases all its data**. Only for a fresh start. |

**Check:** `npm run db:info` lists thirteen rows, V1 to V13, each with
`Success` in its State column.

## 6. The Settings File

The backend reads its settings from one file, `backend\.env.local`. Git
ignores that file, so whatever you put in it can never end up on GitHub by
accident. Create it by copying the example that comes with the code, then
open it in VS Code:

```powershell
Copy-Item backend\.env.example backend\.env.local
code backend\.env.local
```

Every line in the file has a comment above it explaining what it is.
BookLife has only three settings, and only the first one needs a value.
There are no secrets to make and no third-party app to register: the sign-in
tokens are made fresh by the backend each time someone signs in, and nothing
in this file is a key. Whenever you change the file, stop the backend and
start it again (section 7), because it reads the file only at start-up.

| Setting | What it is | What to put |
| --- | --- | --- |
| `DATABASE_URL` | Where the database is, with the user name and password Docker gave it. | `postgresql://booklife:booklife_local@localhost:5434/booklife`, exactly as the comment above it shows. Change `5434` to `5435` only if you had to in section 5. |
| `CORS_ALLOWED_ORIGINS` | Which websites may call the API from a browser. | Leave it blank. Blank means the local website, `http://localhost:5174`. Section 10 fills it in on Render. |
| `RATE_LIMIT_PER_MINUTE` | How many requests one address may make in a minute before the API answers "too many". | Leave it blank. Blank means 120. |

That password, `booklife_local`, is not a secret: it is the one
`docker-compose.yml` gives the database on every computer, and that database
can only be reached from your own PC. The live database in section 10 gets a
password of its own, which never goes into this file.

The finished file, comments aside:

```text
DATABASE_URL=postgresql://booklife:booklife_local@localhost:5434/booklife
CORS_ALLOWED_ORIGINS=
RATE_LIMIT_PER_MINUTE=
```

**Check:** `git status` does not list `backend/.env.local` (git ignores it),
and the file's `DATABASE_URL` line ends in `/booklife`.

## 7. Start the Backend and the Frontend

The backend and the frontend each need their own terminal, and each keeps
running until you press **Ctrl+C** in its terminal. The easiest way is VS
Code: open the folder (**File**, **Open Folder**, pick
`C:\workspace\booklife-webapp`), open the terminal (**View**, **Terminal**),
and click the **split terminal** icon at the top right of the terminal panel
so you have two side by side. Docker Desktop must be open and the database
started (section 5) before you begin.

1. In the left terminal, start the backend:

   ```powershell
   npm run dev:backend
   ```

   Wait for a line like `Ready` with `http://localhost:8457`. The first start
   takes a little longer while Next.js prepares itself.

2. In the right terminal, start the frontend:

   ```powershell
   npm run dev:frontend
   ```

   Wait for `Local: http://localhost:5174/`.

3. Open **http://localhost:5174** in your browser. The BookLife home page
   should appear, forest and all.

4. Check the backend's health page at
   **http://localhost:8457/api/health?database=true**. It should show
   `"status": "ok"` and, further along, `"schemaVersion": "13"`. Without
   `?database=true` the page answers `ok` without looking at the database at
   all; that cheaper check is the one a hosting service asks for every few
   seconds. If it says `degraded`, read the `error` text: it names what is
   wrong, usually that Docker is not running or the settings file is
   missing.

**Making the workshop yours.** The tools (Your Stories, Characters, Worlds,
Goals, Notebook, Art Grab) ask you to sign in. A fresh database has nobody in
it, so the very first visit to **Sign in** shows **Make This Workshop Yours**
instead of a sign-in form:

1. Click **Sign in** at the top right of the site, or open
   http://localhost:5174/sign-in.
2. Fill in **Your name** (what your shelf is called by, such as "Natahlia's
   Stories"), your **email**, and a password of **at least 10 characters**;
   a few words together are easy to remember and hard to guess. Click **Set
   up the workshop**.
3. You are now the **owner** of this workshop: the account that claimed it,
   and the only one who can invite others (section 8). You land on Your
   Stories, empty and waiting.

Nothing about this sign-in leaves your computer. The email is only a name to
sign in with (BookLife never sends mail), and the password is stored
scrambled in your own database. If you forget it later, section 11 says what
to do.

To stop everything: Ctrl+C in each terminal, then `npm run db:down` if you
want the database off too (your data is kept).

**Check:** the health page says `ok` with `"schemaVersion": "13"`, and the
header of http://localhost:5174 says **Signed in as** your name.

## 8. Filling It: Nothing to Load

BookLife has no data-loading step. A new database holds no stories,
everything in the workshop is made by writing in it, and the forest
photographs and the fonts come with the website. So this section is about
the first things to do, not a command to run.

1. **Start a story.** Open Your Stories (http://localhost:5174/stories) and
   add one: a title and a line about it. Its page is the book editor: the
   overview (the story, its world, its cast), the manuscript (chapters and
   scenes, where the writing happens and saves itself as you type), the
   corkboard (a card per scene, dragged into order) and the beat sheet
   (fifteen beats of a story's shape, with your notes against each).

2. **The other tools** are in the header: Characters (sketches and each
   story's cast), Worlds, Goals (your words per day against a target),
   Notebook, and Art Grab (pictures, kept in the database). Each is empty
   until you use it.

3. **Invite someone, if you want to.** Only the owner sees the Family page
   (http://localhost:5174/family). **Make an invite link** gives you a link
   that works once, for a week; send it yourself, by text or however you
   like, since BookLife sends no email. Whoever opens it makes their own
   account, and their stories, characters, worlds, notes and pictures are
   theirs alone. The same page makes a reset link for anyone who forgets
   their password, including you.

An invite link made on your computer only works on your computer's BookLife
(it points at http://localhost:5174), so a friend's phone cannot use it;
that is what section 10 is for. The `npm run images` command in the repo is
for replacing the forest photographs and you do not need it.

**Check:** a story you add on Your Stories is still there after you stop
everything (the last line of section 7) and start it again (section 9).

## 9. Starting It Again Next Time

After the first setup, starting BookLife is six short steps and about two
minutes:

1. Open **Docker Desktop** and wait for **Engine running**.
2. Open VS Code on `C:\workspace\booklife-webapp` and open a split terminal.
3. `npm run db:up` (if the database is already running, nothing happens).
4. Left terminal: `npm run dev:backend`
5. Right terminal: `npm run dev:frontend`
6. Open http://localhost:5174 and sign in.

To stop: Ctrl+C in both terminals. The database can stay running, or stop it
with `npm run db:down`; closing Docker Desktop stops it too, and your writing
is kept either way.

**Getting your parent's newer changes.** Their repository is your `upstream`
(section 4). Pull their work into your `dev` branch, then redo the install
and migration steps in case they added libraries or database tables:

```powershell
git fetch upstream
git merge upstream/dev
npm install
npm run setup
npm run db:migrate
```

Then restart the backend and the frontend, and `git push` so your fork on
GitHub has the merged branch too. If `git merge` complains about a conflict,
you changed the same lines they did; ask for help with that one rather than
guessing.

**Check:** after a merge, `npm run db:info` shows every migration as
`Success`, and the health page's `schemaVersion` is the highest V number in
`backend\db\migration`.

## 10. Optional: Put It on the Internet

This gives your BookLife a public address, so you can write from a phone or
let family join from their own homes. Nothing in it is needed to run
BookLife at home, it is the longest section, and it is fine to come back to
it weeks later. Three free services share the work, and each signs you in
with your GitHub account: **Neon** holds the database, **Render** runs the
backend and **Vercel** serves the website. Do the steps in this order,
because each one needs an address from the one before. Render and Vercel ask
for 16 or older (section 2). The longer explanations are in
[database-migrations.md](database-migrations.md),
[backend-hosting-options.md](backend-hosting-options.md) and
[vercel-hosting.md](vercel-hosting.md).

Two files in the code hold your parent's live backend address and will need
yours: `frontend\vercel.json` (the website forwards every `/api` call to that
Render address) and `frontend\src\test\security.test.ts` (a test that checks
the address in `vercel.json` is the expected one, so `npm run check` would
fail if you changed only the first file). Step 4 changes both. Nothing else
in the code names a live address; the README and the notes in `brain/`
mention your parent's, and those are only words.

1. **Neon: the database.** Sign up at https://neon.tech with GitHub and
   create a project called `booklife` with Postgres **17**, the same version
   as in Docker. Neon shows a connection string that looks like
   `postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require`, in two
   flavours: **pooled** (the host name contains `-pooler`) for the app, and
   **direct** for building the tables. Copy both somewhere safe: the
   password in them is the one real secret in this guide, and it belongs
   nowhere but Neon's page, Render's settings and the command below. Build
   the tables with Flyway, from the repo folder in PowerShell with Docker
   Desktop running, with the pieces of the **direct** string in place of the
   capitals:

   ```powershell
   docker run --rm -v "${PWD}/backend/db/migration:/flyway/sql:ro" flyway/flyway:11 "-url=jdbc:postgresql://HOST/DBNAME?sslmode=require" "-user=USER" "-password=PASSWORD" -locations=filesystem:/flyway/sql migrate info
   ```

   Expect `Successfully applied 13 migrations`, then a table with V1 to V13
   as `Success`. Run the same command again whenever a new migration file
   appears in the code, before you deploy a backend that needs it.

2. **Render: the backend.** Sign up at https://render.com with GitHub. Click
   **New**, **Web Service**, and connect your fork. Settings: Root Directory
   `backend`; Build Command `npm ci --include=dev && npm run build` (the
   `--include=dev` matters: without it TypeScript is missing on Render's
   machine and the build fails); Start Command `npm start`; Instance Type
   **Free**; Health Check Path (under Advanced) `/api/health`. Add these
   environment variables:

   | Name | Value |
   | --- | --- |
   | `NODE_ENV` | `production` |
   | `NODE_VERSION` | `24` |
   | `DATABASE_URL` | Neon's **pooled** string. It should end with `?sslmode=require`, as `backend\.env.example` shows for a hosted database; if Neon's copy has more after that (such as `&channel_binding=require`), delete that part. |

   Click **Create Web Service** and wait a few minutes for the build. Your
   backend's address is `https://<name>.onrender.com`; open
   `<that address>/api/health?database=true` and expect `ok` with
   `"schemaVersion": "13"`.

3. **Vercel: the website.** Sign up at https://vercel.com/signup, choose
   **Hobby**, and **Continue with GitHub**. Click **Add New**, **Project**,
   import your fork, click **Edit** next to Root Directory and choose
   `frontend`. Vercel detects Vite by itself (Build Command `npm run build`,
   Output Directory `dist`); leave the build settings alone, add no
   environment variables, and click **Deploy**. Your site's address is
   `https://<project>.vercel.app`. Until step 4 its `/api` calls still go to
   your parent's backend, so do not sign in on it yet.

4. **Point your website at your backend.** In VS Code open
   `frontend\vercel.json` and replace `https://booklife-api.onrender.com`
   with your Render address. Open `frontend\src\test\security.test.ts` and
   change the same address in the two places it appears (one plain, one
   written as a pattern with a backslash before each dot:
   `booklife-api\.onrender\.com`). Run `npm run check` from the repo folder
   to prove the test agrees with the file, then save your change to both
   branches, because Vercel and Render both deploy from `main`:

   ```powershell
   git add -A
   git commit -m "Point the live site at my own backend"
   git push origin dev
   git checkout main
   git merge dev
   git push origin main
   git checkout dev
   ```

   Vercel and Render notice the push and redeploy within a few minutes.

5. **Finish the Render settings.** On Render open your service, then
   **Environment**, and add `CORS_ALLOWED_ORIGINS` =
   `https://<project>.vercel.app`. Save, and Render restarts the backend
   with the new setting. The website reaches the API through its own
   address, so this list is a second lock: it only matters if a page ever
   calls the Render address directly.

6. **The checks on GitHub.** Your fork carries the same checks as the
   original (`.github\workflows\ci.yml`): every push to `dev` or `main` runs
   the formatter, both apps' tests, the migrations on a fresh Postgres, a
   dependency audit and two security scanners. A fork's workflows are
   switched off until you open the **Actions** tab of your fork on GitHub
   and click the green button that enables them. Do that: it is the robot
   that tells you a push broke something. A private repository gets 2,000
   free minutes a month and one push uses about 10 to 15, so there is room
   for a push or two a day.

7. **Check it end to end.** `https://<project>.vercel.app/api/health?database=true`
   says `ok` with `"schemaVersion": "13"`; **Sign in** on your site shows
   **Make This Workshop Yours** (the live database is a fresh one, separate
   from Docker's); and a story you add there shows up on your phone.

Good to know once it is live:

| Fact | What it means for you |
| --- | --- |
| A free Render service sleeps after 15 minutes without visitors. | The first visit after a quiet spell takes up to a minute to answer; the site says the workshop may be waking up and tries once more by itself. |
| A free Render workspace has 750 hours a month, counted while services are awake. | One service that sleeps when idle fits easily; keeping it awake around the clock does not. |
| Neon's free database has 0.5 GB of room and sleeps after 5 minutes idle. | Text is small (a whole novel is about half a megabyte); pictures in Art Grab are what fill it, about a thousand of them. The first query after a sleep is slow, the rest are normal. The Family page shows the room left. |
| Vercel's Hobby plan is for non-commercial sites. | BookLife qualifies. Ads or selling anything would not. |
| The live database is separate from the one in Docker. | It starts empty, and the first person to sign in there claims it as owner, exactly as in section 7. |
| Every push to `main` redeploys both the website and the backend. | Run `npm run check` before pushing, so a broken build never reaches `main`. |

The limits are from
[free-tier-limits.md](../references/free-tier-limits.md), which read them
from Render's free page and Neon's pricing pages on 2026-10-04, Vercel's
fair-use page on 2026-09-27 and GitHub's Actions billing page on 2026-09-28.

**Check:** step 7 passed, and `git status` on `dev` says `nothing to commit,
working tree clean`.

## 11. When Something Goes Wrong

Read the last few lines a command printed before anything else: nearly every
problem names itself there. Then find the closest line below.

| What you see | What it means | What to do |
| --- | --- | --- |
| `'git' is not recognized` (or `node`, `npm`, `docker`) | The program is not installed, or this PowerShell window is older than the install. | Open a new PowerShell window. If it still happens, reinstall the program (section 3). |
| `running scripts is disabled on this system` | PowerShell blocks `npm`'s helper script. | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, then try again. |
| `git clone` says `Repository not found` or `Authentication failed` | GitHub does not know you may see the repository. | Accept the collaborator invitation (section 4, step 1). When Git opens a browser window, sign in there; do not type your GitHub password into the terminal. |
| `git` warns about `dubious ownership` | Git is cautious about a folder another Windows user created. | `git config --global --add safe.directory C:/workspace/booklife-webapp` once. |
| `error during connect` with `dockerDesktopLinuxEngine`, or `Cannot connect to the Docker daemon` | Docker Desktop is not running. | Open Docker Desktop and wait for **Engine running**. |
| Docker Desktop says WSL 2 is incomplete or virtualization is off | Windows is missing a feature Docker needs. | Run `wsl --install` in a PowerShell opened as administrator, restart the computer. If Docker still complains about virtualization, that is a setting in the computer's firmware (BIOS): ask for help with that one. |
| `port is already allocated` for 5434 | Another program owns port 5434. | The port note in section 5: `.env` with `POSTGRES_PORT=5435`, and `5435` in `DATABASE_URL`. |
| `Port 5174 is in use` or `8457 is in use` | An older backend or frontend is still running somewhere. | Close the other terminal, or close VS Code and open it again. |
| The health page says `Backend settings are missing or invalid` | `backend\.env.local` is missing or `DATABASE_URL` is blank or not a `postgresql://` address. The message names which. | Fix that line (section 6) and restart the backend. |
| The health page says `degraded` and mentions `ECONNREFUSED` | The backend cannot reach the database. | `npm run db:up`, then refresh. |
| Flyway says `Validate failed: Migration checksum mismatch` | A migration file that already ran was edited. | Undo the edit. A change to the database structure always goes in a new `V14__...sql` file, never in an old one. |
| The site shows **The Workshop Is Out of Reach** | The website cannot reach the backend: it is not running, or the database is down. | Start the backend (section 7) and check the health page. The notice tries again by itself. |
| A writing page says **Not saved yet. Your words are safe here; trying again shortly.** | The backend stopped answering while you wrote. | Your words stay in the browser until the server has them. Start the backend; it keeps trying. If you closed the tab, the next visit offers the words back under **Words Never Saved**. |
| **Sign in** shows a plain sign-in form, not **Make This Workshop Yours**, on a database you thought was fresh | Someone already claimed it, perhaps you on an earlier try. | Sign in with that email. For a truly fresh start, `docker compose down -v` then `npm run db:up` (this erases every story in it). |
| **Make This Workshop Yours** says the password needs at least 10 characters | Too short. | Pick a longer one: a few words together. |
| You forgot your password | BookLife sends no reset email. | Still signed in somewhere? Open the Family page and make a reset link for yourself. Signed out everywhere, on a workshop with nothing in it yet: `docker compose down -v`, `npm run db:up`, set it up again. With writing in it: ask for help rather than guessing. |
| An invite or reset link shows **This Link Will Not Work** | It was used already, is older than a week, or was cancelled. | Make a new one on the Family page. |
| `npm run check` fails with `Coverage for lines (84%) does not meet global threshold (85%)` | New code without tests. | Write the tests; do not lower the number. |
| The live site shows the out-of-reach notice or takes ages | Render's free backend was asleep. | Wait a minute and refresh once. |
| `git merge upstream/dev` reports a conflict | You and your parent changed the same lines. | Do not guess: ask for help, or run `git merge --abort` to go back to how it was. |

If nothing here fits, start over from a clean state: Ctrl+C in both
terminals, `npm run db:down`, close VS Code, then follow section 9 from the
top. The git-ignored files you created (`backend\.env.local`, the root
`.env`) survive all of that, and so does your writing.

**Check:** you know which two lines of a failing command to read first: the
last few, and then the row above that matches them.

## 12. Words Used in This Guide

| Word | Meaning |
| --- | --- |
| API | A program that answers questions from other programs instead of showing pages to people. BookLife's backend is one: the website asks it for your stories and it answers with data. |
| Backend | The half of BookLife that talks to the database, checks who is signed in and answers the website. Runs on port 8457. |
| Branch | A named line of work in Git. BookLife has `dev` (where work happens) and `main` (the stable copy, which the live site runs). |
| Clone | Copying a repository from GitHub to your computer. |
| Commit | A saved snapshot of your changes in Git, with a message saying what changed. |
| Container | A sealed box in which Docker runs a program with everything it needs, without installing it on Windows. |
| CORS | The rule a browser follows about which websites may read an API's answers. `CORS_ALLOWED_ORIGINS` is BookLife's list. |
| Docker | The program that runs containers. Docker Desktop is its Windows version. |
| Environment variable | A named setting a program reads when it starts, such as `DATABASE_URL`. Locally they live in `backend\.env.local`; on Render, in its dashboard. |
| Flyway | The tool that builds the database tables by running the migration files in order. |
| Fork | Your own copy of someone else's repository on GitHub, under your account. |
| Frontend | The website itself: what the browser shows. Runs on port 5174. |
| Git | The program that tracks every change to the code and syncs it with GitHub. |
| GitHub | The website where repositories are stored and shared. |
| Invite link | A one-time link the owner makes on the Family page so someone can join. It works once, for a week. |
| localhost | Your own computer's address, as seen from a browser on it. `http://localhost:5174` is the website running on your machine. |
| Migration | A numbered SQL file that changes the database structure one step. `V1` to `V13` are the ones BookLife has. |
| Node.js | The program that runs JavaScript outside a browser. Both halves of BookLife run on it. |
| npm | Comes with Node.js. Downloads the libraries a project uses and runs the project's commands (`npm run ...`). |
| Owner | The first account made on a workshop. It claimed the workshop, and only it sees the Family page. |
| Port | A number that tells your computer which program a connection is for. 5174, 8457 and 5434 are BookLife's three. |
| Postgres | The database program. Short for PostgreSQL. |
| Push | Sending your commits from your computer up to GitHub. |
| Repository (repo) | A project's folder as Git sees it: all the files and their whole history. |
| Session | What keeps you signed in: a random token in a browser cookie, made by the backend when you signed in. |
| Terminal | The window where you type commands. PowerShell is Windows's terminal; VS Code has one built in. |
| Upstream | In this guide, your parent's repository, the one your fork was copied from. |
| Workshop | One BookLife database and everyone who signs in to it. Your copy at home is one workshop; a copy on the internet is another. |

---

**Sources for the facts that are not BookLife's own.** Age rules, all read
2026-10-20:
[GitHub Terms of Service](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)
(section B.3, 13 or older),
[Vercel Terms of Service](https://vercel.com/legal/terms) ("Age and
Eligibility", at least 16),
[Render Terms of Service](https://render.com/terms) (section 1, anyone under
16 prohibited; last modified 2026-07-10),
[Neon's terms page](https://neon.com/terms-of-service) (no minimum age
stated).
[Docker Desktop's licence page](https://docs.docker.com/subscription/desktop-license/)
(free for personal use, education, non-commercial open source and small
businesses), read 2026-10-20.
[Node.js release lines](https://nodejs.org/en/about/previous-releases) (24
and 22 are LTS, 26 is Current), read 2026-10-20. Hosting limits:
[free-tier-limits.md](../references/free-tier-limits.md). Everything else is
read from the code as it stood on 2026-10-20: the `package.json` scripts,
`docker-compose.yml`, `backend/.env.example`,
`backend/src/server/config/env.ts`, `frontend/vite.config.ts`,
`frontend/vercel.json`, `.github/workflows/ci.yml`, the thirteen files in
`backend/db/migration`, and the guides in this folder.
