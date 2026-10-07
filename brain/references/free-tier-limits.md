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

**Source:** Render's own "Deploy for Free" page (https://render.com/docs/free),
**checked 2026-10-04** before deploying: spin-down after 15 idle minutes,
about a minute to wake, 750 free instance hours per workspace per month
shared by every free service in it (a spun-down service uses none), all
free services suspended until the next month when they run out, and the
local filesystem lost on every spin-down. BookLife and SpaceLife share one
workspace, so neither should be kept awake by a pinger or a frequent cron.

## Neon: the likely database host

- Free tier: about **0.5 GB** of storage, 100 compute-hours a month, no card.
- Sleeps after 5 minutes idle; the first query after that takes a moment.
- Gives a **pooled** connection string (hostname contains `-pooler`) for the
  app and a **direct** one for migrations. Use the direct one with Flyway.

BookLife's data is mostly text. A finished novel is around 0.5 MB; a
thousand of them would fit. Pictures are the one thing that grows: since
step 18 they live here too, in `art_files`, each shrunk to 2000 px and
written as WebP (typically 100 to 400 KB, plus a thumbnail of about 10 to
30 KB), so roughly a thousand pictures fill what is left. Every picture
viewed for the first time is read from Neon through Render, which counts
against the 5 GB of transfer a month; a browser keeps each one a year
after that. Should the pictures outgrow Neon, `storage_key` lets them move
to a bucket (see "Picture storage" below).

**Source:** Neon's pricing and free-plan pages (https://neon.com/pricing,
https://neon.com/faqs/free-plan-limits-and-quotas), **checked 2026-10-04**
before provisioning: 0.5 GB storage and 100 compute-hours per project,
scale-to-zero after 5 idle minutes, 5 GB of public network transfer per
project per month, pooling (PgBouncer) on every plan, up to 100 projects.

## Picture storage: what was weighed for Art Grab

**Checked:** 2026-10-05, before step 18. Postgres on Neon was chosen
(decision log); these are the alternatives as they stood.

- **Cloudflare R2:** 10 GB-month of storage, 1 million Class A and 10
  million Class B operations a month, no charge for downloads (Cloudflare's
  own pricing page, https://developers.cloudflare.com/r2/pricing/). The
  pricing page does not say whether a card is needed; third-party pages
  from 2026 (costbench.com, nubbo.app) say Cloudflare asks for a payment
  method before R2 can be switched on, and charges past the free tier.
  *Inferred, not observed:* the card requirement was not seen in
  Cloudflare's dashboard.
- **Backblaze B2:** the first 10 GB free, no card to sign up, free
  downloads up to three times the average stored each month (1 GB a day on
  the free account). *From third-party pages only* (freetier.co,
  websiterating.com); Backblaze's own page was not read.
- **Render's disk:** not an option; the free instance's filesystem is lost
  on every redeploy, restart and spin-down (https://render.com/docs/free).

Two facts about the path a picture takes, from Vercel's own pages:

- **Uploads through the rewrite:** Vercel's limits page
  (https://vercel.com/docs/limits, updated 2026-09-16) gives a proxied
  request (a rewrite to an external origin) 120 seconds; it names no body
  size limit for rewrites (the 4.5 MB limit there is for Vercel Functions,
  which BookLife does not use). *Observed* 2026-10-06: a photo of 5 to
  10 MB uploaded through the live site was saved (build log 26f).
- **Caching through the rewrite:** "Vercel honors cache-control …
  headers from upstream servers on external rewrites", by default for
  projects created on or after 6 April 2026 (BookLife's was created
  2026-10-03) (https://vercel.com/docs/rewrites, updated 2026-08-11). The
  API marks pictures `private` and everything else `no-store`, so
  nothing of a writer's is kept on Vercel's CDN.

## Unsplash: the photographs

See [images.md](images.md). Free to use, no attribution required, no selling
unaltered copies; "Unsplash+" photos are excluded. **Checked:** 2026-10-03.
