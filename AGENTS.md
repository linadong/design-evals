# Design Evals · rules for coding agents

Live at https://evals.linadong.design (Vercel project `design-evals`). An identical copy is `AGENTS.md` for Codex: change both together.

## Publishing: only through `npm run release`

Lina approves every production deploy against a full change list.

- Never run `vercel deploy`, `vercel promote` or `vercel rollback` for this project yourself. On 2026-12-17 live went out from the local folder 16 minutes before its commit; on 2026-12-16 the same habit almost reverted the portfolio homepage.
- The release script uploads only `origin/main`, as a clean copy. Uncommitted or unpushed work never goes live, so commit and push first. Keep work Lina hasn't approved for release on a branch, not on `main`.
- Steps: commit → push to `main` → `npm run release:check` (deploys nothing; prints the commits and every file that changes live) → show Lina that list → after she approves, `npm run release -- --by "<session name>"` → note the release in `README.md`. If she doesn't approve, revert it on `main` (`git revert`).
- The script refuses if `origin/main` doesn't contain what is live (it reads `/version.json`), if another release holds the lock, if the build check or tests fail, or if the new deployment's API doesn't see its model key. When it refuses, report why to Lina. Don't work around it.
- This tool is released on its own, separately from linadong.design. The portfolio only links here; don't add this tool's app or API back into the portfolio.
- Secrets live only in Vercel environment variables and the local `.env` (never committed, never uploaded).
