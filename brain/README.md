# brain

Everything written about BookLife that isn't code. If you are picking the
project back up, or you are Claude starting a fresh session, read this file
first, then the folder you need.

| Folder | What's in it | Read it when |
| --- | --- | --- |
| [architecture/](architecture/) | How the system is put together, the build log with diagrams, and the decisions behind it | Before changing structure, adding a feature folder, or re-litigating a choice |
| [references/](references/) | External facts we depend on: free-tier limits, photo licences; each one dated | Before relying on "I think the limit is…" |
| [docs/](docs/) | Step-by-step guides: run it locally, migrate the database, ship it | You want to *do* something |
| [chat-history/](chat-history/) | One dated summary per working session | You want to know what happened last time and what was left open |
| [summary.md](summary.md) | The running summary for Rick: newest entry first, what, where, why and impact, with the state at a glance | Rick says "continue": read it first and present it, then keep it current |

## Start here

1. [architecture/overview.md](architecture/overview.md): the pieces, how a
   request flows, the rules the code follows.
2. [architecture/build-log.md](architecture/build-log.md): what every step
   created and why, with the diagrams.
3. The newest file in [chat-history/](chat-history/): what the last session
   did and what it left unverified.
4. [docs/end-to-end-process.md](docs/end-to-end-process.md): the whole
   journey as a checklist, with what is done ticked off.

## How to keep it useful

A brain folder rots the moment it starts lying, so a few habits:

- **Write down the *why*, not just the *what*.** Code already says what it
  does. What it can't say is that Postgres runs on 5434 because two other
  Postgres servers already own 5432 and 5433 on this PC.
- **Date every external fact and link its source.** Free-tier limits change.
  A claim with a date can be re-checked; one without can only be trusted or
  deleted. `references/` files carry a *Checked* line for this.
- **Say what was verified and what wasn't.** "Thirteen tests against a real
  Postgres" and "looks right to me" are different claims, and the difference
  matters when something breaks three weeks later.
- **Correct in place, don't append.** When something changes, edit the line
  that is now wrong. History lives in git and in `chat-history/`, not in
  stale paragraphs. The decision log is the one append-only file.
- **Prune.** A file nobody reads is worse than no file, because it still
  gets trusted.

## The one file not to touch

[architecture/claude-design.md](architecture/claude-design.md) is kept
exactly as Rick wrote it. It still talks about a church website; that is
known and deliberate.
