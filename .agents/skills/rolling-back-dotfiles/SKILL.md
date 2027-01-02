---
name: rolling-back-dotfiles
description: Finds and restores tools, configs, or setups that were removed or replaced in this dotfiles repo, from git history alone. Use when asked to roll back, bring back, or restore something, or to find when or why it was removed.
---

# Rolling back dotfiles

History is the only rollback record; this repo keeps no marker tags or archive branches. Two eras:

| Era                   | Ref                | Paths                                      |
| --------------------- | ------------------ | ------------------------------------------ |
| 2026-01-31 to now     | `master`           | chezmoi source names, `dot_config/zed/...` |
| 2023-03 to 2026-01-30 | tag `yadm-history` | home-relative names, `.config/helix/...`   |

The eras share no ancestor, so search with `--all`. Most commits before November 2026 say only `update`: search by path and content, not by message.

## 1. Find the removal

```bash
git fetch origin --tags
# Deleted files, newest first. Use '*/zed/*' when a short name matches too much.
git log --all --diff-filter=D --format='%n%h %as %s' --name-only -- ':(icase)*aerospace*'
# Lines added or removed in shared files: packages, keybindings, env, scripts.
git log --all --format='%h %as %s' -i -G'aerospace' -- '*Brewfile*'
# Reasons, where messages have them. An Amp-Thread-ID trailer names the thread to read.
git log --all --format='%h %as %s' -i --grep='aerospace'
```

A tool can be removed more than once, or leave in several commits. Run `git show --stat <sha>` on each candidate and on its same-day neighbours. Done when you can name the last commit that had the working setup, and every file and shared-file line that belonged to it.

If several versions fit the request, show the dates and differences and ask which one. Otherwise take the last working version.

## 2. Restore it on top of master

Restore as a new change on current `master`. Keep history and refs as they are: no reset, no force-push.

- The commit removed only this tool: `git revert --no-commit <sha>`. Older commits conflict in shared files: take back only the tool's lines, and `git rm` files that `master` has since deleted (`DU` in `git status -s`). Start from a clean worktree, or work in a new one, so a failed revert cannot mix with other edits.
- The commit mixed in other changes: `git restore --source=<sha>^ -- <paths>` for files the tool owned. In shared files, re-add only its lines by hand, because restoring the whole file undoes later work.
- From `yadm-history`: `git show <sha>^:<path>`, written to the chezmoi source name (`.config/x` becomes `dot_config/x`).

Then account for what changed since:

- Remove its paths from `.chezmoiremove`, which would delete the restored files on apply. Check `.chezmoiignore` and the machine guards in `AGENTS.md`.
- If another tool replaced it, such as Rift for AeroSpace, ask whether to remove the replacement. Two tools can fight over the same keys or LaunchAgents.
- Check that the package still exists and its config format still matches the current version.
- Old `.age` files can hold revoked keys. Ask for current values instead of trusting them.

## 3. Verify

Run `mise run dotfiles:check` and review `chezmoi diff` for the restored targets. Report the source commit, what came back, and what you adapted. Commit, push, and apply only when the user asks.
