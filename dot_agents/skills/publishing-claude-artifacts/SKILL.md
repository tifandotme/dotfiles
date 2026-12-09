---
name: publishing-claude-artifacts
description: Publishes a self-contained HTML page as a claude.ai artifact from the terminal. Use only when the user asks for a claude.ai or Claude artifact; otherwise use the harness's own artifact tool.
---

Run on macOS only; `box` has no Claude login.

1. Write one self-contained HTML file: inline CSS and JS, no backend, no external files.
2. Publish it: `mise run claude:artifact -- publish FILE.html --favicon EMOJI`. Add `--url claude.ai/code/artifact/ID` to update an existing artifact in place.
3. The task picks the account from `CLAUDE_CONFIG_DIR`: Hadl under `~/projects/work`, personal elsewhere. It prints the account before publishing. If that is the wrong account, change directory and rerun.
4. Reply with the printed `https://claude.ai/code/artifact/...` link.

Other commands: `list`, `read`, `pull`, `versions`, `delete --yes`. Run `mise run claude:artifact -- --help` for the rest.

Artifacts start private. Do not put the link in a PR, Linear issue, or Slack message until the user has shared it; teammates cannot open a private one. `share --org` returns HTTP 403 with this token, so ask the user to open the artifact on claude.ai and use its Share menu (org-wide on Hadl).

If the task reports an expired login, ask the user to run the `claude auth login` command it prints.

The tool uses a private Anthropic API and can break without notice.
