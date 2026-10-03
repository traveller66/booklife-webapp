# chat-history

One file per working session, so the next session starts knowing what the
last one did, including the things that never reach a commit message: what
was tried and abandoned, what was verified and how, what was left
half-finished.

**Filenames:** `YYYY-MM-DD-short-slug.md`. Two sessions in a day get `-2`.

These are summaries written from the session, not transcripts. The exact
wording of a conversation isn't recoverable here, and the useful part is the
reasoning anyway.

## Template

```markdown
# YYYY-MM-DD · <what the session was about>

**Where it started:** one line of context.

## Done
- What was built or changed, with commit hashes where they exist.

## Decided
- Decisions and their reasoning. Anything durable also goes in
  ../architecture/decision-log.md: this is the narrative, that is the index.

## Verified
- What was actually tested, and how. Be precise: "thirteen tests against the
  Docker Postgres 17" beats "tested".

## Not verified
- What was written but never run or looked at. The most valuable section.

## Open / next
- What the next session should pick up first.
```

The **Not verified** section is the one that earns this folder. Code that
typechecks and was never executed looks identical in a diff to code that was
exercised; only a note distinguishes them.
