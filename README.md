# Design Evals

A free research workbench for designers: enter a target company's URL, add page screenshots, and turn the evidence into a bounded product, interaction or visual design proposal. Built by Lina Dong.

Public version (v0.5, Chinese UI): https://evals.linadong.design

## What changed from the invite beta (v0.4)

- No access code. Anyone can start research.
- Daily quota per anonymous visitor (signed HttpOnly cookie), reset at 00:00 Beijing time:
  3 companies per day, 5 AI analyses per company, 15 page collections.
  Per-network cap of 9 companies (IP stored only as an HMAC digest) and a site-wide cap of 150 AI analyses per day.
  A collection that returns no content does not use a company slot. Invalid input is not charged.
- Counters live in Vercel Runtime Cache (namespaced `design-evals-quota-v1`); locally they fall back to process memory. If the cache is evicted, counts reset early; DeepSeek is prepaid, so the balance is the hard ceiling.
- Screenshots up to 20 MB are compressed in the browser (≤1600 px wide, ≤4.8 MP, WebP/JPEG under ~950 KB) before being saved to localStorage or sent to the model.
- Privacy and usage page: `public/privacy.html`. Feedback goes by email.
- The model instructions address any designer, not Lina; the outreach draft uses a `[你的名字]` placeholder.

## Run locally

Requires Node.js 24 or later.

```sh
npm ci
cp .env.example .env   # add your model key and a 32+ character DESIGN_EVALS_SESSION_SECRET
npm run dev            # http://localhost:4317
npm run check          # 56 tests
npm run build
```

## Deploy on Vercel

Vercel project `design-evals` (linadongcafa-5606s-projects). Publish only with the release script, never with `vercel deploy` / `vercel promote` by hand (rules in `CLAUDE.md`):

```sh
git push origin main            # only pushed commits on main can be released
npm run release:check           # deploys nothing: copies origin/main, runs build + tests, prints the change list
npm run release -- --by "<who>" # after Lina approves the list: deploy, verify, promote, confirm live
```

The script uploads a clean copy of `origin/main` (no local edits, no `.env` files), writes `/version.json`, refuses unless `origin/main` contains the live commit, holds a lock (`.git/release.lock`), checks the new deployment's version and that `/api/design-evals/status` reports `aiConfigured: true`, then promotes. Releases are logged in `.git/release-history.log` with a rollback command. `--live-commit` was needed only for the first scripted release, because live had no `/version.json` yet (live was verified identical to `533e1fb`, all 37 deployed files).

Releases:
- 2026-12-17: `b361bda` (release script added; nothing changes for users), `dpl_HEiTNxcnxub7ygDkpmq56jQmUFd5`. Checked after release: `/version.json` = `b361bda`, status API `aiConfigured: true`, home / privacy / robots 200, `.env` and `CLAUDE.md` 404, portfolio redirect 308 here. Rollback target `dpl_3tU9WWMVwfKwdb3JUtrricUBDAiu`.
- 2026-12-17: `1d9c85d` (English interface), approved by Lina. Checked after release: `/version.json` = `1d9c85d`; English walkthrough of every step and dialog on the live site shows no untranslated UI text and no console errors; the 中文 / EN switch works both ways; home, privacy and status API 200. Rollback: `vercel promote dpl_HEiTNxcnxub7ygDkpmq56jQmUFd5`.
- 2026-12-17: `60d678d` (no live file changes; redeploy to pick up `BROWSERLESS_TOKEN`), approved by Lina. Checked after release: status API `screenshots: true`; a live collection of linadong.design returned the page text plus a 1440 × 1000 desktop screenshot in about 4 s. Rollback: `vercel promote dpl_7U1FWUWZYstkzQFAKdTJH8SvzyMp`.

Environment variables (Production + Preview): `AI_PROVIDER`, `DEEPSEEK_API_KEY` (sensitive), `DEEPSEEK_MODEL`, `DESIGN_EVALS_SESSION_SECRET` (sensitive), `BROWSERLESS_TOKEN` (sensitive). Optional limits: see `.env.example`.

Search indexing is allowed since 2026-12-16 (noindex removed).

## Live since 2026-12-16

- https://evals.linadong.design (moved from the old Lovart report, which stays at https://lina-product-evals.vercel.app).
- Portfolio Lab page links here; `linadong.design/lab/design-evals-beta` redirects here (308).

## Not done yet

- (Done 12-17) Vercel Web Analytics is on; `/assets/analytics.js` only runs on evals.linadong.design.
- (Done 12-17) The old invite-code beta and its API were removed from the portfolio site.
- (Live 12-17) Automatic screenshots: `BROWSERLESS_TOKEN` (sensitive, Production + Preview) added by Lina; endpoint `production-sfo.browserless.io`. Users can still upload their own screenshots.
- (Live 12-17) English UI: a 中文 / EN switch in the top bar. Default follows the browser language (Chinese browsers → Chinese, others → English); `?lang=en` / `?lang=zh` force it, and the choice is remembered. Chinese templates stay the source; `public/i18n.js` swaps rendered UI text through `public/i18n-en.js`, never user drafts. In English, collected-source notes and the AI's main fields are English, the LinkModel sample is English (`public/sample-en.js`), and the privacy page has an English version.
