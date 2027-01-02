Ship this thread's changes through a pull request, so I can check the preview before it goes live.

- If this thread has uncommitted or unpushed changes, commit only those on a feature branch (never master), push, and open a PR or update the open one. Wait for checks and the Cloudflare preview, give me the preview link, and stop. Do not merge.
- If the PR changes only docs/, .agents/, .github/ or AGENTS.md, Cloudflare starts no build. Run `vp run check` locally, give me the PR link instead of a preview, and stop. On the next click, treat that local check as the passing check; there is no deploy to wait for.
- If there is nothing new to push and the PR is open with passing checks, squash merge it, then check that tifan.me serves the change.
