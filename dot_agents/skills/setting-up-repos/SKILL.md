---
name: setting-up-repos
description: Sets up repos and GitHub Actions the way Tifan does. Use when creating a repo or project in any language, when adding or editing a workflow, CI, or Renovate config, or when choosing a website's framework, host, or deploys.
---

# Setting up repos

Read the file for your task:

- Any workflow or composite action, new or edited: [github-actions.md](github-actions.md).
- A JavaScript or TypeScript project, even a single script: read [js-projects.md](js-projects.md) before you create any file, then follow the steps below.
- A website, or its framework, host, previews, or deploys: read [websites.md](websites.md) too, before you pick a template.
- A repo's Ship prompt, or a change to its deploy or PR flow: load the `setting-up-ship-prompts` skill.

In an existing repo, its own `AGENTS.md` and workflows win over this skill. Apply the rules to the lines you touch, and report other mismatches instead of fixing them.

## New repo

1. **Create it** under `~/projects/personal/<name>`, private, with default branch `master`.
2. **Write `AGENTS.md`**: what the repo is for, its commands, and the reasons a reader cannot find in the code.
3. **Expose commands as `mise` tasks** in `.mise/tasks/<name>`, with a `#MISE description=` header. A JS project keeps its `package.json` scripts instead.
4. **Pin tool versions** once, in the file that owns them: `mise.toml`, `.node-version`, `package.json`, or `versions.env`.
5. **Add CI** when the repo has a check or test command. Follow [github-actions.md](github-actions.md). For a site on Cloudflare, Workers Builds is the CI: follow [websites.md](websites.md) instead.
6. **Add `.github/renovate.json`** when the repo pins anything, including actions:

   ```json
   {
     "$schema": "https://docs.renovatebot.com/renovate-schema.json",
     "extends": ["github>tifandotme/renovate"],
     "enabledManagers": ["github-actions", "mise"]
   }
   ```

   List only the managers the repo uses. The runner in `tifandotme/renovate` finds every `tifandotme` repo that has this file, so the repo needs no Renovate workflow or token. The shared preset already sets the npm release age, action pinning and weekly lockfile maintenance; add a rule only for what differs.

Done when the check command passes locally, the first CI run on `master` is green, and `bunx --package renovate renovate-config-validator` passes. Skip the parts that do not apply, and say which.
