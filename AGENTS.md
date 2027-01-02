# Chezmoi Dotfiles

macOS-first dotfiles, chezmoi + age encryption. Shells: system Zsh on macOS and Homebrew Zsh on Ubuntu. Two machines:

- main macOS: primary, full desktop/dev env.
- Ubuntu VPS `box`: secondary, headless/server.
- `box` is reachable at all times with `ssh eddies@box-tailnet` (Tailscale). Its login shell is Zsh, which globs unquoted patterns; send multi-line or regex-heavy commands with `ssh box-tailnet bash -s <<'EOF'`.
- The main Mac is reachable from box with `ssh macbook` (prefix `PATH=/opt/homebrew/bin:$PATH`). Amp runner ids are `box` and `macbook` (personal account) and `box-work` and `macbook-work` (work account).
- `box` context: read `~/projects/personal/box/GLOSSARY.md` when work concerns the `box` VPS. Read `~/projects/personal/box/AGENTS.md` before changing that repository.
- `box-agents-autostart.service` and the `agents:*` tasks are also part of the box repo's setup. Before changing them, read "Memory budget" in `~/projects/personal/box/AGENTS.md` and `ops/alloy/README.md` there. Box monitoring finds runners and threads by the unit name `box-agents-autostart.service`, the `--runner-id` flag, and `AMP_CURRENT_THREAD_ID`; change both repos together.
- `box` disk space, empty `~/projects`, or worktree copy-on-write: `~/projects` is a reflink XFS loop-mounted from the sparse file `/var/lib/twig.img`, and `git twig` needs source, destination and `.git` inside it. Root (`/`) backs the image, so `df -h ~/projects` can overstate free space; run `df -h / ~/projects` and use the smaller number. An empty `~/projects` means the mount is down (check `findmnt ~/projects`); the repos are in the image. Grow only while root has more free space than the growth: `truncate`, `losetup -c` (loop number changes per boot), `xfs_growfs`. XFS cannot shrink.

Scoped `AGENTS.md` files are not installed to `$HOME`.

### Machine Targeting

- All machines: leave files/template blocks unguarded.
- macOS only: `.chezmoi.os == "darwin"`.
- VPS `box` only: `.chezmoi.hostname == "box"`.
- OS guards for platform behavior, hostname guards for `box`-specific.
- No macOS desktop tooling on `box`.

Examples:

```gotemplate
# Applies to all machines:
brew "starship"

# Applies only to the main macOS machine:
# {{ if eq .chezmoi.os "darwin" -}}
cask "tinycast"
# {{- end }}

# Applies only to the Ubuntu VPS named box:
{{ if eq .chezmoi.hostname "box" -}}
server_role = "headless"
{{ end -}}
```

Many templates use comment-safe chezmoi delimiters:

```gotemplate
# chezmoi:template:left-delimiter="# {{" right-delimiter=}}
```

Changes template actions from `{{ ... }}` to `# {{ ... }}`. Keeps source files valid pre-render; directives are comments in shell, Brewfile, TOML, YAML.

Use custom delimiter style when format supports `#` comments:

```gotemplate
# {{ if eq .chezmoi.os "darwin" -}}
brew "mas"
# {{- end }}
```

Use normal Go template delimiters when no custom delimiter set:

```gotemplate
{{ if eq .chezmoi.os "darwin" -}}
macos-only-value
{{ end -}}
```

### Package Management

- Prefer a package manager declaration for each program:
  - Homebrew packages and casks: `dot_Brewfile.tmpl`; shared entries are unguarded, machine-specific entries are guarded.
  - Bun global packages: `run_onchange_02_install-bun.sh.tmpl`.
  - Python CLI tools: `run_onchange_03_install-uv-tools.sh.tmpl`.
  - Third-party agent skills: `dot_apm/apm.yml`, pinned as `owner/repo/path#<sha> # <branch>`; `run_onchange_after_04_install-apm-skills.sh.tmpl` runs `apm install -g`, and Renovate opens the update PRs. Authored skills live in `dot_agents/skills/`, which is public. Skills with personal or employer details live in the private `tifandotme/skills` repo and are pinned in `dot_apm/apm.yml` like third-party ones.
  - Runtime and tool versions: `dot_config/mise/config.toml.tmpl`.
- Use `run_after_05_install-cli-tools.sh.tmpl` only for standalone CLI tools without a suitable package-manager install. Prefer the tool's official installer, check whether the CLI already exists before installing, and account for how it updates itself.

### Chezmoi Workflow

- This repository is the chezmoi source for the macOS machine and the Ubuntu VPS `box`.
- Edit managed configuration through chezmoi source files under this repo, then run `chezmoi apply` or `chezmoi apply --dry-run` as appropriate.
- Do not create runtime symlinks to source files. Let chezmoi manage target files.
- Before editing a nested area, read the nearest scoped `AGENTS.md`; it overrides or extends this root guidance.
- When adding, renaming, or converting a managed file to `.tmpl`, check the Neovim IDE setup: filetype detection in `dot_config/nvim/init.lua`, formatting in `dot_config/nvim/lua/formatting.lua`, and language servers in `dot_config/nvim/lua/lsp.lua`. Verify the source filename gets the intended filetype and that tools can handle its template directives.
- `dot_agents/AGENTS.shared.md.tmpl` is included in the guidance for Amp (`dot_config/private_amp/AGENTS.md.tmpl`) and Claude (`dot_agents/CLAUDE.shared.md.tmpl`). Keep it harness-neutral. Put guidance that names one harness's tools or features (for example Amp's `create_thread` or the runner's New Worktree button) in that harness's own file, not in the shared file.
- Remove or replace a tool in its own commit that names it (`chore: remove zed configuration`), with the reason in the body when it is not obvious. That commit is the rollback point; do not add marker tags or archive branches. To bring something back, load the repo-local `rolling-back-dotfiles` skill.
- Remove stale targets with `.chezmoiremove`; when a source file now targets that path, delete the target by hand instead.
- For changes to user workflows or shortcuts, check `docs/dotfiles-workflows.html` and update affected cards. Verify steps against source files and keep each card's `<!-- Sources: ... -->` pointer current.

### GUI-launched Processes

- GUI apps launched by `launchd` do not source shell startup files or project-scoped `mise.toml` files. They receive the launchd environment instead.
- `Library/LaunchAgents/private_com.tifan.global-envs.plist.tmpl` is the shared GUI environment; it embeds `GITHUB_TOKEN` from the decrypted secrets, so keep the `private_` prefix. Keep its PATH minimal and stable; do not copy the full interactive shell PATH.
- GUI-launched scripts must use absolute paths for required external commands. Tinycast commands use `/opt/homebrew/bin/mise`; tasks that delegate to shared `dot_config/theme` scripts set a minimal stable PATH: `/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin`.
- Keep shared `dot_config/theme` scripts portable to `box` by resolving commands through their inherited PATH instead of hardcoding macOS paths.
- Do not set `CLOUDSDK_ACTIVE_CONFIG_NAME` globally when the account varies by project. Use an explicit wrapper or project-scoped `mise.toml`.
- macOS checks privacy permissions (Accessibility, Screen Recording) against a LaunchAgent's own process, and everything it starts inherits it, including tmux servers. `bash -c` replaces itself with its last command, so start jobs that need grants through a signed launcher, as `com.tifan.amp-runners.plist.tmpl` does with `Amp Runners.app`. Check attribution with `log show --last 1m --predicate 'subsystem == "com.apple.TCC"' | rg AUTHREQ_ATTRIBUTION`.
- Validate the rendered launch-agent plist with `plutil -lint`; use the shared shell and template checks from `dot_agents/AGENTS.shared.md.tmpl`.

## Shell Configuration

- Shared exported environment belongs in `dot_profile.tmpl`, sourced by `dot_zshenv.tmpl` and read by Bash login shells when no Bash-specific profile exists. Keep it quiet for noninteractive agents and SSH.
- Shared aliases and shell functions belong in `dot_config/shell/interactive.sh`. Zsh sources it from `dot_zshrc`; keep syntax compatible with both shells.
- Keep Zsh completion and widgets in `dot_zshrc`. Do not add Bash startup files; retain Bash for scripts and recovery. Disable fzf's Ctrl-R binding when Atuin owns history search. Use `zoxide init --cmd cd` for `cd`/`cdi`.
- Use `mise run` for user-invoked workflows. Put installed tasks in `dot_config/mise/tasks/<group>/executable_<action>` and checkout-only tasks in `mise-tasks/dotfiles/`, which chezmoi ignores. Use executable file tasks with `#MISE` and `#USAGE` headers (`//MISE` and `//USAGE` in Bun scripts). Read parsed `usage_*` values in the implementation instead of adding a second CLI parser. Keep raw argv for transparent wrappers. Use `#MISE dir="{{cwd}}"` for installed tasks that need the caller's directory. Reserve `dot_local/bin/` for executables that must be addressed by path.
- Use Bash 3.2-compatible scripts for simple orchestration and Bun for structured data. Avoid Python. Start Bun entrypoints with `#!/usr/bin/env bun`. Use Bun-native APIs first and compatibility APIs when they are the simplest correct option. Use Bun Shell (`$`) for ordinary subprocesses and `Bun.spawn` or `Bun.spawnSync` for terminal or process control.
- Prefer built-ins. When a Bun task script needs an external package and can tolerate registry access on first run, pin the import to an exact version (for example, `package@1.2.3`). Keep recovery scripts dependency-free.
- Declare Zsh and Atuin packages in `dot_Brewfile.tmpl` and source integrations directly. No plugin manager is needed.
- Check global task discovery with `mise tasks ls --global`. Render templates with `chezmoi execute-template`, run shell syntax checks and ShellCheck, then inspect a dry run before applying.

## Definition of Done

- `mise run dotfiles:check` passes
- Keep a regression check only when it protects an observable behavior. Extend an existing check first and remove throwaway verification scripts.

## Agent skills

### Issue tracker

Issues live in Linear. Use Linear MCP in the Citra workspace and Citra (TIF) team; default new issues to Backlog. See `docs/agents/issue-tracker.md`.

When a change replaces behavior that an open issue describes, update that issue in the same task, or ask to close it.

### Triage labels

Use the five default triage labels. See `docs/agents/triage-labels.md`.

### Domain docs

Read applicable agent instructions and ADRs; this repo does not use `CONTEXT.md`. See `docs/agents/domain.md`.
