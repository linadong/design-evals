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
npm run check          # 52 tests
npm run build
```

## Deploy on Vercel

Vercel project `design-evals` (linadongcafa-5606s-projects). `.vercelignore` keeps `.env*` out of uploads.
Environment variables (Production + Preview): `AI_PROVIDER`, `DEEPSEEK_API_KEY` (sensitive), `DEEPSEEK_MODEL`, `DESIGN_EVALS_SESSION_SECRET` (sensitive). Optional limits: see `.env.example`.

Search indexing is allowed since 2026-12-16 (noindex removed).

## Live since 2026-12-16

- https://evals.linadong.design (moved from the old Lovart report, which stays at https://lina-product-evals.vercel.app).
- Portfolio Lab page links here; `linadong.design/lab/design-evals-beta` redirects here (308).

## Not done yet

- (Done 12-17) Vercel Web Analytics is on; `/assets/analytics.js` only runs on evals.linadong.design.
- The old invite-code API still ships with the portfolio build (`portfolio-site/scripts/design-evals-beta`); nothing links to it.
- Automatic screenshots (Browserless) are not configured; users upload screenshots.
- English UI.
