---
name: rolling-back-dotfiles
description: Restores tools, configs, or setups that were removed or replaced in this dotfiles repo, from git history. Use when asked to roll back, bring back, or restore something, or to find when or why it was removed.
---

# Rolling back dotfiles

Git history is the rollback record. Follow these steps in order.

## 1. Find the last working version

```bash
git fetch origin --tags
tool=aerospace
git log --all --diff-filter=D --format='%n%h %as %s' --name-only -- ":(icase)*$tool*"
git log --all --format='%h %as %s' -i -G"$tool"
```

The first search lists the tool's deleted files, newest first. The second lists commits that changed lines naming it in any file, such as packages, keybindings, and scripts. Many old messages only say `update`, so judge a commit by `git show <sha>`, not by its message. For a short name such as `zed`, use `*/zed/*` in the first search.

The removal commit is the newest one that deleted the tool's main config. Restore the version just before it, `<sha>^`, unless the user named another date. Done when you have listed every file the tool owned and every line other files had for it.

## 2. Restore it on a new branch from `origin/master`

Write each owned file to its chezmoi source path:

```bash
git show "<sha>^:<old-path>" > <source-path>
```

Commits before 2026-01-31 use home paths: write `.config/x` to `dot_config/x`.

In files the tool shared with others, add back only its lines by hand. Then make it work today:

- Remove the tool that replaced it in the same change, so the two do not compete for keys or LaunchAgents.
- Delete its entries from `.chezmoiremove`, which would remove the restored files on apply.
- Check that the package still exists and that the config matches its current version.
- Ask for current values of any restored secret, because old ones can be revoked.

## 3. Open a PR

Run `mise run dotfiles:check`, commit as `feat: restore <tool>`, and open a PR that names the source commit, what came back, and what it replaces. Apply on the machines after the user merges it.
