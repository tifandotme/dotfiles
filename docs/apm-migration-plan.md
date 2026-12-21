# Plan: move agent skills from the skills CLI to APM

Status: proposal, not started. Findings and test evidence: [`docs/research/apm.md`](research/apm.md).

Replace the `skills` CLI with APM everywhere, and let a self-hosted Renovate open one weekly PR per repository when upstream skills change. Renovate updates `dot_apm/apm.yml` in this repo for user scope, and `apm.yml` plus `apm.lock.yaml` plus the deployed skill files in each active project. Dependabot cannot do this yet: its bundled APM cannot read current lockfiles, and the fix is still unmerged.

## Who owns what

| Thing                                          | Owner after the move                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------ |
| List of third-party user skills and their pins | `dot_apm/apm.yml` in this repo, applied to `~/.apm/apm.yml` by chezmoi         |
| Deploying user skills to harness folders       | APM, run by a chezmoi `run_onchange_after_` script                             |
| User lockfile and download cache               | APM, local only (`~/.apm/apm.lock.yaml`, `~/.apm/apm_modules/`); not committed |
| Hand-written user skills                       | chezmoi, unchanged (`dot_agents/skills/`, `symlink_` entries for Claude)       |
| MCP servers                                    | chezmoi, unchanged (`run_after_06_configure-mcp-servers.sh.tmpl`)              |
| Secrets                                        | `~/.secrets` as now; APM finds GitHub credentials through `gh auth token`      |
| Project skills                                 | `apm.yml`, `apm.lock.yaml` and the deployed folders, all committed             |
| Hand-written project skills                    | Plain committed folders in `.agents/skills/`, as now                           |
| Updates                                        | Renovate PRs; nobody runs `apm update` by hand                                 |

No user-scope lockfile is committed. Each entry is pinned to a full commit SHA or a tag, so the manifest alone fixes what gets installed. Committing a lock next to `dot_apm/apm.yml` would make Renovate run a project-scope install inside the chezmoi source and commit skill folders into it.

## Harness targets

| Place              | APM targets                                                                                                                                                          |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| box, user scope    | `agent-skills` (Amp reads `~/.agents/skills`)                                                                                                                        |
| Mac, user scope    | `agent-skills` and `claude` with `CLAUDE_CONFIG_DIR=~/.config/claude`; then `claude` again with `APM_HOME=~/.apm-hadl` and `CLAUDE_CONFIG_DIR=~/.config/claude-hadl` |
| `box`              | `agent-skills`; the Claude symlinks were removed on 2026-12-21                                                                                                       |
| `resume`           | `agent-skills` and `claude`, replacing the tracked `.claude/skills/typst` symlink                                                                                    |
| `then`, `contacts` | `agent-skills`                                                                                                                                                       |

Targets stay out of `dot_apm/apm.yml` and are passed with `--target`, so APM never rewrites the chezmoi-managed manifest and the file needs no template.

## Manifest rules

- One string entry per skill folder: `owner/repo/path/to/skill#<ref>`. Never use `--skill` or object entries; neither bot reads them.
- Repos without suitable tags: `#<full sha> # <default branch>`. Renovate opens digest updates as the branch moves.
- Repos with skill-relevant tags: `#vX.Y.Z`, or `#<sha> # vX.Y.Z` to keep digest pinning.
- `windmill-labs/windmill-cli-docs` in `box`: pin the tag that matches `WINDMILL_VERSION` in `versions.env`, and turn Renovate off for it so the docs move with the server bump.
- Pin a folder, never a whole repo. Whole-repo installs pulled in a Claude plugin, a repo dump and an MCP server in testing.

## User scope in this repo

New and changed files:

- `dot_Brewfile.tmpl`: add an unguarded `brew "apm"`.
- `dot_apm/apm.yml`: generated once from the current global lock, with each skill pinned to the commit installed today, so the cutover changes no skill content. Generator used in testing: `/tmp/apm-plan/gen-manifest.sh`. Also fix `humanizer` to `blader/humanizer/skills/humanizer` and drop the stale Mac-only `/var/folders/...` entry.
- `run_onchange_after_04_install-apm-skills.sh.tmpl` replaces `run_onchange_04_install-skills.sh.tmpl`. It embeds the hash of `dot_apm/apm.yml` so it reruns when the manifest changes:

```bash
#!/usr/bin/env bash

# chezmoi:template:left-delimiter="# {{" right-delimiter=}}
# dot_apm/apm.yml hash: # {{ include "dot_apm/apm.yml" | sha256sum }}

set -Eeuo pipefail

if ! command -v apm >/dev/null 2>&1; then
	printf '%s\n' 'Skipping user skills: apm is not installed'
	exit 0
fi

config_home=${XDG_CONFIG_HOME:-$HOME/.config}
# {{ if eq .chezmoi.os "darwin" -}}
# Always set CLAUDE_CONFIG_DIR: without it APM moves its records to ~/.claude/skills.
CLAUDE_CONFIG_DIR="$config_home/claude" apm install -g --target agent-skills,claude
mkdir -p "$HOME/.apm-hadl"
cp "$HOME/.apm/apm.yml" "$HOME/.apm-hadl/apm.yml"
APM_HOME="$HOME/.apm-hadl" CLAUDE_CONFIG_DIR="$config_home/claude-hadl" apm install -g --target claude
# {{ else -}}
apm install -g --target agent-skills
# {{ end -}}
```

- `run_onchange_02_install-bun.sh.tmpl`: drop `skills`.
- `dot_config/mise/tasks/updater/executable_start`: drop the `Agent skills` step. Renovate PRs replace it, and `chezmoi apply` deploys merged pins.
- `.github/renovate.json` and `.github/workflows/renovate.yml`: copy the box workflow. chezmoi ignores dot-prefixed source paths, so neither file reaches `$HOME`. `RENOVATE_TOKEN` needs read access to the private `tifandotme/skills`.
- `docs/dotfiles-workflows.html`: add an "Update agent skills" card (merge the Renovate PR, then `chezmoi apply`), with a `<!-- Sources: ... -->` pointer.

Renovate config for this repo:

```json
{
  "$schema": "https://docs.renovatebot.com/renovate-schema.json",
  "extends": ["config:recommended"],
  "enabledManagers": ["apm"],
  "branchPrefix": "deps/",
  "dependencyDashboard": false,
  "packageRules": [
    {
      "matchManagers": ["apm"],
      "groupName": "agent skills",
      "semanticCommitType": "chore",
      "semanticCommitScope": "skills"
    }
  ]
}
```

Run `mise run dotfiles:check`, `chezmoi execute-template`, ShellCheck and `chezmoi apply --dry-run` before applying.

### One-time cutover per machine

APM refuses to overwrite a folder it did not write, and on the Mac the Claude folders hold symlinks into `~/.agents/skills`. Writing through those symlinks with `--force` would be unsafe, so delete first:

1. Record the current state: `ls ~/.agents/skills ~/.config/claude*/skills > /tmp/skills-before.txt`, and copy the skills CLI lock.
2. Remove every folder or symlink the skills CLI lock names from `~/.agents/skills`, `~/.config/claude/skills` and `~/.config/claude-hadl/skills`. Leave the chezmoi-managed names alone.
3. `chezmoi apply`. Homebrew installs `apm`, chezmoi writes `~/.apm/apm.yml`, and the new script deploys.
4. Check: `apm list -g` shows every skill as locked. On the Mac, also `APM_HOME=~/.apm-hadl CLAUDE_CONFIG_DIR=~/.config/claude-hadl apm list -g`. Compare names with `/tmp/skills-before.txt`. Expect `ip-as-logo` to become `ip-as-logo-skill`.
5. `bun remove -g skills`, then delete `~/.agents/.skill-lock.json` (box) or `~/.local/state/skills/.skill-lock.json` (Mac).

## Projects

### Common steps

1. Generate `apm.yml` from `skills-lock.json`: one folder entry per skill (use `skillPath`), `targets:` as listed above. The v1 project locks have no commit, so pin to the current branch head or a matching tag and expect content changes.
2. Delete the folders the old lock lists, plus any Claude symlinks to them, and `skills-lock.json`.
3. `apm install`. Check that no `.mcp.json` appeared, and review the skill diff.
4. Commit `apm.yml`, `apm.lock.yaml`, `.gitattributes`, `.gitignore` and the deployed folders.
5. Add a CI job: `microsoft/apm-action` with `setup-only: 'true'` and `apm-version: '1.0.0'`, then `apm install --frozen` and `apm audit --ci`.
6. Add `"apm"` to Renovate's `enabledManagers`, with the `agent skills` group rule above.
7. Check a fresh clone: `apm install --frozen` passes and `git status` stays clean.

### Order

1. `resume`: lowest risk. One upstream skill (`lucifer1004/claude-skill-typst`, `main`), one hand-written skill, no MCP, used only on the Mac. Replace the tracked `.claude/skills/typst` symlink with the `claude` target. It runs Dependabot for Actions only, so add the box Renovate workflow limited to `["apm"]` and keep Dependabot for Actions. This proves the bot loop on a small repo.
2. `box`: 18 upstream skills, already on self-hosted Renovate. Rehearsed in full on a clone. Pin `windmill-cli-docs` to `#v1.913.0` (the current `WINDMILL_VERSION`) and add `{"matchPackageNames": ["windmill-labs/windmill-cli-docs"], "enabled": false}`, so a Windmill bump edits both pins in one commit. Add one line under the JIT index in `AGENTS.md`: upstream skills come from `apm.yml`; add one with `apm install owner/repo/path#ref` and never edit deployed copies. The branch `docs/cloudflare-migration` (Mac `box-cloudflare-migration`) picks this up on its next rebase.
3. User scope: this repo, box first, then the Mac. Every agent session reads these skills, so it goes after the bot loop works on two repos.
4. `then`, `contacts`: local only, no remote, lock untracked. `apm install` from a generated manifest, no bot. Or leave the folders as plain files and delete `skills-lock.json`. Either way they stop depending on the CLI.
5. Archived repos (`infra`, `cmpnion-test`, `actual`, `hevy-cli`): leave them alone. Their committed skill folders keep working without the CLI. Unarchive and migrate only if they come back into use.
6. `pi-extensions`: only hand-written skills, nothing to migrate.

### Docs that name the skills CLI

- `pi-extensions/packages/pi-handoff/README.md` tells readers to run `npx skills add ...mattpocock/skills --skill handoff`. That is install advice for other people; optionally add `apm install -g mattpocock/skills/skills/productivity/handoff` beside it.
- `hevy-cli/README.md` does the same, but the repo is archived; leave it.
- In this repo, `AGENTS.md` and `dot_agents/AGENTS.shared.md.tmpl` do not mention the skills CLI. Add one line to the root `AGENTS.md` package list: third-party user skills belong in `dot_apm/apm.yml`.

## Hand-written skills

- User scope: keep them in `dot_agents/skills/` with the per-profile `symlink_` entries. APM leaves unknown folders alone. Moving them to `~/.apm/skills/` would let APM fan them out to every target, but the two Claude profiles carry different sets, so the move would need one source folder per `APM_HOME`. Revisit if a third harness arrives.
- Projects: keep them as committed folders in `.agents/skills/`. Move them to `.apm/skills/` only when a repo targets more than one harness and the copies need to stay in sync. `resume` is that case for `logging-job-applications`, if Claude should see it.
- A hand-written skill whose name matches an upstream skill blocks the install. That collision is wanted.

## Update workflow

- Renovate (self-hosted, Saturdays 09:00 Asia/Jakarta, like box) is the bot. With a lockfile it runs `apm install --no-frozen` and commits the manifest, lock and changed skill files. Without one (user scope) it edits the pins only.
- Grouping: one `agent skills` PR per repo per week. Split the Windmill tag or tag-based majors out later if the group gets noisy.
- Cooldown: `minimumReleaseAge` works only for tag updates. Digest updates have no release timestamp, and Renovate's default `timestamp-required` would hold them forever. Use the weekly schedule as the cooldown, and add `{"matchUpdateTypes": ["minor", "patch", "major"], "minimumReleaseAge": "3 days"}` for tags if wanted.
- Security review: the PR diff shows the full skill text change, and Renovate's table links each upstream compare. In projects, CI runs `apm install --frozen` and `apm audit --ci`, which catch lock-only PRs, edited copies and hidden Unicode. For user scope, add a PR job that copies `dot_apm/apm.yml` into a scratch project with `targets: [agent-skills]`, then runs `apm install` and `apm audit --ci`. Always merge by hand; no automerge.
- Dependabot: not usable until dependabot-core#16792 ships. Then test it on `resume` with string entries before using it anywhere.
- Custom Actions (weekly `apm update --yes` plus a PR action): fallback only. `apm update` moves `#<sha> # main` pins to the newest release tag, which is the wrong rule for branch-tracked skills.

## Rollback

- User scope, one step: `cp ~/.apm/previous/apm.yml ~/.apm/previous/apm.lock.yaml ~/.apm/ && apm install -g`, or revert the Renovate commit and `chezmoi apply`.
- User scope, back to the skills CLI: revert the cutover commit (restores `run_onchange_04_install-skills.sh.tmpl` and the `skills` package). Run `apm uninstall -g` for each entry, or delete the APM-deployed folders, then `chezmoi apply`; the old script reinstalls the missing skills.
- Projects: revert the migration commit. It restores `skills-lock.json` and the old folders together.
- APM itself: `brew uninstall apm`, then remove `~/.apm`, `~/.apm-hadl` and `~/.apm-local`.

## Risks and unknowns

- A missing `CLAUDE_CONFIG_DIR` on a manual `apm install -g` on the Mac moves APM's records to `~/.claude/skills`. Mitigation: run installs only through the chezmoi script, or add a mise task that sets the variables.
- Renovate found no digest for `cursor/plugins` in the dry run. Check the first real run, and pin by hand if it persists.
- Untested in a real Actions run: whether the default `renovatebot/github-action` image installs `apm` on demand. If not, set `RENOVATE_BINARY_SOURCE=install` or use the full image.
- Lockfile compatibility: APM 0.37 to 0.39.1 refuse newer lockfiles. Keep Homebrew `apm` on both machines and `apm-version` in CI moving together, and bump CI first.
- Name change: `ip-as-logo` becomes `ip-as-logo-skill`. Check that Amp still loads it.
- Two files with hidden characters in the user set: identify them with `apm install -g --verbose` before the cutover.
- Weekly noise: about 22 upstream repos track `main`, so most weeks bring a user-scope PR. Grouping keeps it to one PR.
- APM is new: 1.0.0 shipped 2026-12-18 after weekly 0.x releases. Expect behavior changes; re-run the rehearsal before each phase.

## Test first

1. Push a branch of `resume` with the migration and the Renovate workflow. Run the workflow by hand, with the typst pin one commit behind. Confirm Renovate opens a PR with lock and file changes and that the APM CI job passes on it.
2. On box, regenerate the manifest from the live lock, install it in a fake `HOME`, and compare the result with `~/.agents/skills` (done once on 2026-12-21; repeat right before the cutover).
3. On the Mac, run the two-profile install in a fake `HOME` with real `CLAUDE_CONFIG_DIR` paths under it, then start Claude Code against that profile and list its skills.

## Decisions needed

1. Branch or release tracking for the 7 repos with real tags: follow the default branch (same as today), or pin release tags (fewer, reviewed updates; `mattpocock/skills` `v1.3.2` is behind `main`).
2. `agent-browser` skill: pin it to the tag that matches the installed `agent-browser` CLI version, or let it follow `main`.
3. Windmill docs: tie `windmill-cli-docs` to `WINDMILL_VERSION` (proposed), or let Renovate move it to the newest tag.
4. `resume` bot: add self-hosted Renovate for APM only (proposed), or wait for Dependabot.
5. Local-only repos (`then`, `contacts`): migrate to APM, or freeze as plain folders.
6. Hand-written user skills: keep them in chezmoi (proposed), or move them under `~/.apm/skills/`.
7. Tag cooldown: none beyond the weekly schedule, or 3 days for tag updates.
