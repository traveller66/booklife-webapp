# Free-tier limits

The project's standing constraint is that everything stays free or
near-free, the only intended expense being an optional domain
(~$10–15 a year). These are the limits that shape decisions.

**Re-check anything here before betting on it.** Hosting plans change
quietly. Most of these were checked for SpaceLife in late September 2026 and
carried over; the dates say which.

## GitHub Actions: the CI we're using

- **2,000 minutes a month** on the Free plan for private repositories
  (BookLife's is private). Public repositories on standard runners are free.
- Each job bills as at least a whole minute. BookLife's CI is six parallel
  jobs of a few minutes each, so one push costs roughly 10–15 minutes;
  100 pushes a month fits with room to spare. Pushes that touch only
  `brain/` or `*.md` don't run it at all.
- A newer push to the same branch cancels the run still in progress.

**Source:** [GitHub: how Actions usage is measured](https://docs.github.com/en/billing/concepts/product-billing/github-actions).
**Checked:** 2026-09-28 (SpaceLife), carried over 2026-10-03.

## GitHub code scanning

- **CodeQL** is free only for public repositories. BookLife's is private,
  so CI runs **Semgrep's open-source rules** instead (free anywhere, no
  account needed for the public rule packs).
- **Gitleaks** (secret scanning) is free for personal accounts via its
  GitHub action; organisations need a licence key.
- **Dependabot** security and version updates are free on every plan.

**Checked:** 2026-10-03, from the products' own pages. *Inferred, not
observed:* the exact CodeQL restriction wording for private repos on the
Free plan; re-read before relying on it if the repo stays private and a
scanner decision comes up.

## Vercel Hobby: the website host

- **Free** for personal, **non-commercial** projects. Donations to offset
  costs count as non-commercial; ads or selling anything do not.
- About 100 GB of transfer a month: far more than BookLife needs. The forest
  photographs are the largest files, at most 305 kB each and one per visit.
- Cron jobs: **once a day** at most on Hobby. BookLife has no scheduled jobs
  planned; if it ever needs them, GitHub Actions is the free scheduler.
- Builds with the Node version in `frontend/package.json`'s `engines`.

**Source:** [Vercel: fair use](https://vercel.com/docs/limits/fair-use-guidelines),
[Vercel: cron jobs](https://vercel.com/docs/cron-jobs/usage-and-pricing).
**Checked:** 2026-09-27 (SpaceLife), carried over.

## Render: the likely backend host

- Free web services **sleep after ~15 minutes** of no traffic; the next
  request wakes them, taking tens of seconds. Survivable for one writer; the
  website should show "waking up…" rather than an error.
- **No cron jobs** on the free tier.
- Render's own free Postgres is **deleted after 30 days**: use Neon for the
  database.
- 750 free instance-hours a month: enough for one always-on service.

**Source:** project notes from SpaceLife's deploy (2026-09-28); not
re-verified against Render's pricing page. **Confirm before deploying.**

## Neon: the likely database host

- Free tier: about **0.5 GB** of storage, 100 compute-hours a month, no card.
- Sleeps after 5 minutes idle; the first query after that takes a moment.
- Gives a **pooled** connection string (hostname contains `-pooler`) for the
  app and a **direct** one for migrations. Use the direct one with Flyway.

BookLife's data is text. A finished novel is around 0.5 MB; a thousand of
them would fit. Images are the one thing that could grow, which is why
`art_assets` records files rather than storing them: the bytes will live in
object storage (see
[../docs/backend-hosting-options.md](../docs/backend-hosting-options.md)).

**Source:** project notes from SpaceLife's deploy (2026-09-28); re-verify
before provisioning.

## Unsplash: the photographs

See [images.md](images.md). Free to use, no attribution required, no selling
unaltered copies; "Unsplash+" photos are excluded. **Checked:** 2026-10-03.
