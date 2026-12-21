# APM as a replacement for the skills CLI

Checked 2026-12-21 against APM [`v1.0.0`](https://github.com/microsoft/apm/releases/tag/v1.0.0) (released 2026-12-18), the `skills` CLI [`v1.12.1`](https://github.com/vercel-labs/skills/releases/tag/v1.12.1) (both machines run `1.11.0`), Renovate `45.44.5`, and the open Dependabot fix [dependabot-core#16792](https://github.com/dependabot/dependabot-core/pull/16792). All hands-on tests ran in `/tmp/apm-plan` with a fake `HOME`. The plan built on these findings is [`docs/apm-migration-plan.md`](../apm-migration-plan.md).

## Inventory

### User scope

| Machine | Harnesses that read skills | From the skills CLI                                                                               | Authored in chezmoi        |
| ------- | -------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------- |
| box     | Amp (`~/.agents/skills`)   | 65 skills from 22 repos, lock v3 at `~/.agents/.skill-lock.json`                                  | 12 in `dot_agents/skills/` |
| Mac     | Amp (`~/.agents/skills`)   | Same 65, lock v3 at `~/.local/state/skills/.skill-lock.json` (one stale `/var/folders/...` entry) | Same 12                    |

Amp is the only coding harness on both machines. Claude models run inside Amp; the Claude desktop and Android apps are used for non-development work without file access, and Claude Code is deliberately not installed on box. Even so, on the Mac today's script also installs the 65 skills into the Claude Code profiles `~/.config/claude` and `~/.config/claude-hadl`, and chezmoi links the authored skills there with `symlink_` entries in `dot_config/claude*/skills/`. Nothing in the dev workflow reads those copies.

`run_onchange_04_install-skills.sh.tmpl` installs the 65 skills and removes stale ones. `dot_config/mise/tasks/updater/executable_start` runs `bunx skills update -g --bypass-audit`, and `run_onchange_02_install-bun.sh.tmpl` installs the `skills` package. Codex, Pi, Cursor and Gemini are not in use: `~/.codex` exists on the Mac but has no skills. `~/.claude/skills` on the Mac holds two skills outside both systems (`rex`, `terminal-browser`). On box, `~/.config/claude` is an empty directory, probably left by the earlier APM lab.

Of the 22 source repos, 7 publish semver tags that track the skills (`blader/humanizer`, `DietrichGebert/ponytail`, `github/gh-stack`, `mattpocock/skills`, `obsidianmd/obsidian-skills`, `tifandotme/hevy-cli`, `vercel-labs/agent-browser`). `slidevjs/slidev` and `pbakaus/impeccable` have tags for something else. The other 13 have none. `tifandotme/skills` is private.

### Projects

Checked `~/projects/personal` on both machines and the GitHub repositories.

| Repo                             | GitHub          | Skills CLI state                                                                                    | Hand-written skills                                  | Update bot                      |
| -------------------------------- | --------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------- |
| `box`                            | private, active | lock v1, tracked: 17 `windmill-labs/windmill-cli-docs`, 1 `shadcn/ui`                               | 4, tracked in git (`*-actual-*`, `using-actual-cli`) | self-hosted Renovate, Saturdays |
| `resume`                         | private, active | lock v1, tracked: 1 `lucifer1004/claude-skill-typst`, plus a tracked `.claude/skills/typst` symlink | 1 (`logging-job-applications`)                       | Dependabot (Actions only)       |
| `pi-extensions`                  | public, active  | none                                                                                                | 2 (`creating-changesets`, `readme-assets`)           | Dependabot                      |
| `infra`, `cmpnion-test`          | archived        | lock v1, tracked                                                                                    | none                                                 | none                            |
| `actual`, `hevy-cli`             | archived        | none                                                                                                | 4 and 1                                              | none                            |
| `then`, `contacts` (Mac only)    | none            | lock v1, untracked                                                                                  | none                                                 | none                            |
| `box-cloudflare-migration` (Mac) | branch of `box` | same as `box`                                                                                       | same as `box`                                        | same as `box`                   |

`tifan.me`, `tifan.me-cloudinary-mcp`, `trove`, `biznet-salvage` and `tailscale-policy` have no skills. All the project locks are v1: they record `computedHash`, not `commit`. The 4 hand-written skills in `box` are tracked in git; they are only missing from `skills-lock.json`.

Docs that name the skills CLI: `hevy-cli/README.md` (tells users to run `bunx skills add`) and `pi-extensions/packages/pi-handoff/README.md` (tells users to run `npx skills add`). The `box` AGENTS.md only lists `.agents/skills` and stays correct.

## How APM behaves

### Pin each skill folder as a string entry

`apm install owner/repo --skill a --skill b` writes an object entry (`git:` plus `skills:`). Neither bot reads that form. Dependabot skips object entries, and Renovate's `apm` schema reads `dependencies.apm` as [an array of strings](https://github.com/renovatebot/renovate/blob/main/lib/modules/manager/apm/schema.ts), so it drops them. A string that points at the skill folder works for both APM and Renovate:

```yaml
dependencies:
  apm:
    - mattpocock/skills/skills/productivity/grilling#6634aff3416b6cd9cc6ac825ab68349096ff35eb # main
    - windmill-labs/windmill-cli-docs/skills/write-flow#v1.913.0
```

A folder pin also avoids two side effects of whole-repo installs. Installing `blader/humanizer` as a whole repo deployed it as a Claude native plugin and copied the entire repo (workflows, scripts, tests) into `~/.agents/skills/6f6399248ff9bd19/`. Installing `shadcn/ui` as a whole repo added an MCP server to `.mcp.json`. The folder pins `blader/humanizer/skills/humanizer` and `shadcn/ui/skills/shadcn` deploy only the skill.

A root-level skill is named after the repo: `s1dashu/ip-as-logo-skill` lands as `ip-as-logo-skill`, not `ip-as-logo`.

### User scope

- `apm install -g` reads `~/.apm/apm.yml` (or `$APM_HOME/apm.yml`) and writes `apm.lock.yaml`, `apm_modules/` and receipts next to it.
- A manifest without `targets:` plus `--target` on the command line deploys correctly and leaves the manifest byte-for-byte unchanged. A chezmoi-managed `~/.apm/apm.yml` therefore shows no drift.
- The `agent-skills` target writes `~/.agents/skills`, which is all Amp needs. The next two points matter only if a Claude Code profile ever needs skills. The `claude` target writes `$CLAUDE_CONFIG_DIR/skills`, or `~/.claude/skills` when the variable is unset. If an install runs once without `CLAUDE_CONFIG_DIR`, APM moves its records to `~/.claude/skills` and stops tracking the profile copies.
- A second Claude profile works with its own `APM_HOME`: `APM_HOME=~/.apm-hadl CLAUDE_CONFIG_DIR=~/.config/claude-hadl apm install -g --target claude`. Both runs were idempotent. With whole-repo plugin packages, the two `APM_HOME`s collide on `~/.agents/plugins/.claude-plugin/marketplace.json`; folder pins avoid this.
- Removing an entry from the manifest and rerunning removes its files.
- An existing unmanaged folder with the same name (a skills CLI copy) blocks the install with "conflicts with unmanaged file". `--force` overwrites it. Unrelated unmanaged folders, such as the chezmoi-authored skills, are left alone and listed as untracked.
- Local skills in `~/.apm/skills/<name>/` deploy to every target at user scope.
- Lock paths are home-relative (`.agents/skills/grilling`), so the same manifest works on both machines.
- `apm audit` has no `-g`. `apm list -g` reports locked, modified and missing copies. `apm install -g --frozen` refuses to deploy when a copy differs from its locked hash. A plain `apm install -g` keeps an edited copy and warns.
- APM finds credentials for the private `tifandotme/skills` in `GITHUB_APM_PAT_<OWNER>`, `GITHUB_APM_PAT`, `GITHUB_TOKEN`, `GH_TOKEN`, `gh auth token`, or a git credential helper. It failed with none and worked with `gh auth token`.

A manifest generated from the box global lock, with each skill pinned to the commit the skills CLI installed, deployed all 65 skills in 30 seconds. Every skill matched the current copy byte for byte, except that APM adds each repo's `LICENSE` and the humanizer folder no longer carries the repo clutter. APM flagged 2 files with hidden characters.

### Projects

A rehearsal on a clone of `box`:

1. Delete the 18 folders listed in `skills-lock.json` and the lock.
2. Write `apm.yml` with `targets: [agent-skills]` and 18 string entries.
3. Run `apm install`.

The result was 22 skills, no `.mcp.json`, `apm_modules/` added to `.gitignore`, and a `.gitattributes` block that marks deployed files `linguist-generated`. The 4 hand-written skills stay as plain committed folders. `apm audit` ignores them and `apm find` reports them as untracked. A fresh clone passed `apm install --frozen` and `apm audit --ci` with a clean `git status`. Moving from the old copies to `windmill-cli-docs@v1.913.0` and shadcn `main` changed 22 files (+881, −61).

`apm outdated` reads a `#<sha> # main` pin as a commit that should move to the newest release tag. For `mattpocock/skills` it reports `v1.3.2`, which is behind `main`. Do not run `apm update` on branch-tracked pins.

## Update bots

### Renovate works today

Renovate's [`apm` manager](https://docs.renovatebot.com/modules/manager/apm/) matches `(^|/)apm\.ya?ml$`, so `apm.yml` in a project and `dot_apm/apm.yml` in this repo both match. A local dry run (`renovate --platform=local --dry-run=lookup`) on the box clone gave:

- Tag pins (`#v1.913.0`) got `minor` updates to `v1.917.0`, with release timestamps.
- `#<sha> # main` pins got `digest` updates through `github-digest`, with no release timestamp. `cursor/plugins` logged "Could not determine new digest" although `main` had moved; this is unexplained.
- Each skill got its own branch. Grouping needs `packageRules`.

Because digest updates carry no timestamp, `minimumReleaseAge` cannot hold them back. Recent Renovate versions hold updates without a timestamp as pending when `minimumReleaseAge` is set, so set it only for tag updates.

When `apm.lock.yaml` sits next to the manifest, Renovate runs `apm install --no-frozen` and commits every changed file ([#48403](https://github.com/renovatebot/renovate/pull/48403), merged 2026-12-11). Without a lockfile it edits only the manifest. Containerbase has an `apm` installer, so the self-hosted action can fetch the CLI. Replaying that step on the box clone (`CI=true apm install --no-frozen` after a tag bump) changed `apm.yml`, `apm.lock.yaml` and 8 skill files. A fresh clone then passed `apm install --frozen` and `apm audit --ci`.

### Dependabot does not work today

Dependabot's `apm` ecosystem bundles APM older than 0.37 and runs `apm lock`, which cannot read `lockfile_version: '4'`. The fix, [dependabot-core#16792](https://github.com/dependabot/dependabot-core/pull/16792), is still open. Dependabot also skips object-form entries, and for branch pins it updates the lockfile but not the deployed files. A lock-only change fails `apm install --frozen` on a fresh clone; the rehearsal reproduced that failure.

### CI check

The documented PR check is `apm install --frozen` followed by `apm audit --ci`, via `microsoft/apm-action` with `setup-only: 'true'` and a pinned `apm-version`. `apm audit --ci` replays the install in a scratch folder, compares it with the checkout, and scans for hidden Unicode. It exits 1 on any failure.

## Install and versions

APM is in Homebrew core (`brew install apm`); prebuilt binaries for macOS and Linux are on each release. APM 0.37 to 0.39.1 refuse lockfiles written by a newer APM, so upgrade CI and bots before the machines.

## Open questions

- Why Renovate found no digest for `cursor/plugins`.
- Whether the `renovatebot/github-action` default image installs `apm` on demand in a real run.
- Whether Amp warns when a folder name differs from the skill's `name` (`ip-as-logo-skill`).
- Which 2 files carry hidden characters (`apm install -g --verbose`).
- How `apm update` and `apm outdated` treat branch-tracked pins over time. Renovate owns updates in this plan, so only Renovate's behavior was tested.
