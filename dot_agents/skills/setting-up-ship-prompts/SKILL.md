---
name: setting-up-ship-prompts
description: Writes and applies Tifan's Amp Ship prompts from their source in dotfiles. Use when asked to set up, change, check, or fix a Ship prompt or the Ship button for a project, or when a repo's deploy or PR flow changes.
---

# Setting up Ship prompts

The source of truth is `ship-prompts/` in `~/.local/share/chezmoi`. An Amp project's setting is a copy that the next push overwrites, so change the source.

`ship-prompts/repos.json` lists each repo and its Amp project. A repo has either a `file` with its whole prompt, or `steps` that `prompt.md.tmpl` assembles from `steps/`.

A repo's own Ship prompt lives on its Amp project, and not every repo has one. Check with `amp projects list`. If the project is missing, ask Tifan before you create it.

## Steps

1. Read the repo's current flow: its `AGENTS.md`, workflows, host Git integration, and existing prompt. Done when you can say what a push, a PR, and a merge each trigger.
2. Pick the shape:
   - Direct push to the default branch: copy `dotfiles.md` or `box.md`.
   - PR with a preview, then merge: copy `tifan.me.md`.
   - PR with review and approval: use the shared `steps`.
3. Write the prompt so one click needs no typing:
   - Say what the first click does, what a later click does, and where each one stops.
   - Limit commits to this thread's changes.
   - Keep production actions the click should not take, such as migrations or manual deploys, behind a question.
4. Show Tifan the rendered prompt and get his OK.
5. Run `mise run dotfiles:check`, then commit and push under the dotfiles Ship rules.
6. Apply it with `mise run dotfiles:ship-prompts --push`. It overwrites the prompt of every listed project, on both the personal and work accounts, so say that and get his OK first.
7. Verify with `amp projects get <project> --json`: `changesWorkflow` is `custom-ship` and `customShipPrompt` matches the rendered source. For a work project, run it as `mise -C ~/projects/work exec -- amp`.
