---
name: authenticating-browsers
description: "Reuses site-scoped login seeds with agent-browser on Mac and Box. Use when a headless session needs sign-in, when refreshing a login from Helium for Agents, when driving Helium on the MacBook from Box, or when diagnosing Chrome's AppArmor sandbox on Box."
---

# Authenticated browsing

Load the `agent-browser` skill and run `agent-browser skills get core` before
browser commands. Use its task-scoped sessions and snapshot workflow.

Use a managed headless browser: Helium on the Mac (set in `~/.agent-browser/config.json`), Chrome on Box. Open Helium for Agents only for human sign-in or to export a fresh login seed.

## Discover available logins

Scan the seed directory by filename, without printing file contents:

```bash
ls -1 "$HOME/.config/agent-browser/auth/"
```

Each `<hostname>.json` is a site-scoped login seed. Select the file matching the
user's requested site. Verify signed-in access after importing it. If the seed is missing or expired, use the Mac sign-in handoff below.

## Use a seed

Set `HOST` to the selected filename without `.json`, and `URL` to the requested
HTTPS URL on that host. To start a new session, run from the task's worktree:

```bash
export AGENT_BROWSER_SESSION="$(agent-browser session id --scope worktree --prefix "$HOST")"
agent-browser --restore --state "$HOME/.config/agent-browser/auth/$HOST.json" open "$URL"
```

Use `--state` only to bootstrap a new session. For later commands and restarts, use
the same session with `--restore` and omit `--state`:

```bash
agent-browser --restore open "$URL"
agent-browser --restore snapshot -i
agent-browser --restore close
```

The seed is a chezmoi-managed login snapshot. `--restore` saves each task's updated
state separately. Never save runtime state over the seed. State files contain
session credentials; keep them out of logs, screenshots, and artifact directories.
Read access to a seed does not authorize changes to the site's data.

If the task's headless session is already open, keep its session name. Load the seed with `agent-browser --session "$SESSION" state load "$HOME/.config/agent-browser/auth/$HOST.json"`, reopen the protected URL in that session, and verify that the site is signed in.

## Mac sign-in handoff

On the Mac, run `mise run helium:run`, ask the user to sign in to the requested site in Helium for Agents, and wait for confirmation. Export `HOST` as the site's hostname and `ORIGIN` as its canonical HTTPS origin, without a path or trailing slash. To resume on the Mac, also export `SESSION` as the existing headless session name and `URL` as the protected page.

For a Mac-only handoff, the export stays temporary. If the user requests a reusable seed, set `SAVE_SEED=1` in the environment before running the block. For a Box-only refresh, leave `SESSION` unset and set `SAVE_SEED=1`. Saving a seed does not authorize pushing or syncing it.

```bash
bash <<'BASH'
set -Eeuo pipefail
: "${HOST:?Set HOST to the site hostname}"
: "${ORIGIN:?Set ORIGIN to the site HTTPS origin}"
if [[ ${SAVE_SEED:-0} != 1 || -n ${SESSION:-} ]]; then
  : "${SESSION:?Set SESSION to the Mac headless session name}"
  : "${URL:?Set URL to the protected page}"
fi
umask 077
temporary_dir="$(mktemp -d)"
trap 'rm -rf "$temporary_dir"' EXIT

export_session="$(agent-browser session id --scope worktree --prefix "$HOST-auth-export")"
agent-browser --session "$export_session" --cdp http://127.0.0.1:9222 \
  state save "$temporary_dir/full.json"
agent-browser --session "$export_session" close
jq -e --arg host "$HOST" --arg origin "$ORIGIN" '{
  cookies: [.cookies[] | select(.domain == $host or .domain == ("." + $host))],
  origins: [.origins[] | select(.origin == $origin)]
} | select((.cookies | length) > 0 or any(.origins[]; (.localStorage | length) > 0 or (.sessionStorage | length) > 0))' \
  "$temporary_dir/full.json" > "$temporary_dir/seed.json"
if [[ ${SAVE_SEED:-0} == 1 ]]; then
  install -d -m 700 "$HOME/.config/agent-browser/auth"
  install -m 600 "$temporary_dir/seed.json" "$HOME/.config/agent-browser/auth/$HOST.json"
  chezmoi add --encrypt "$HOME/.config/agent-browser/auth/$HOST.json"
fi
if [[ -n ${SESSION:-} ]]; then
  agent-browser --session "$SESSION" state load "$temporary_dir/seed.json"
  agent-browser --session "$SESSION" open "$URL"
fi
BASH
```

Verify signed-in access before continuing. If the import reports skipped origins, check whether the site needs their web storage.

Keep each site's seed separate. The full export is temporary; only that host's
cookies and origin's web storage enter the seed. If a site needs parent-domain
cookies or SSO origins, verify the required scope before expanding the export.

Chezmoi stores seeds under `dot_config/agent-browser/private_auth/` as
`encrypted_private_<hostname>.json.age` and applies private plaintext copies on
the Mac and `box`. After reviewing and syncing the encrypted source, run this on
`box`, then start a fresh task session to import the seed:

```bash
chezmoi apply --recursive --exclude scripts ~/.config/agent-browser/
```

## Drive Helium from Box over SSH

Use this only when the task needs the user's own signed-in browser. Run commands through
`ssh -o BatchMode=yes macbook 'zsh -s'` with a heredoc that sources `~/.zprofile` and
`~/.zshrc`, and pass `--cdp 9222 --pin-tab` to `agent-browser`.

- **Bring the tab forward, then snapshot.** Run `tab tN` before every `snapshot`: sites such as
  Discord ignore clicks in a hidden tab, and switching tabs makes earlier refs stale. If a click
  still does nothing, focus the element and press Space or Enter.
- **Open tabs in the existing window.** `window new` opens a signed-out profile.
- **Reload to confirm a save.** A click that reports `Done` may have changed nothing.
- **Hand over a visible tab.** Before you ask the user to solve a captcha or approve MFA, bring
  the tab forward and check that the prompt is on screen. The user is at the same browser, so
  ask them to leave the tab open.

## Chrome sandbox

`run_onchange_before_05_configure-agent-browser-sandbox.sh.tmpl` installs
`/etc/apparmor.d/agent-browser` on `box`. It permits user namespaces for Chrome
versions under `$HOME/.agent-browser/browsers/` without changing Ubuntu's global
AppArmor restrictions. Keep Chrome's sandbox enabled.

To verify it, open `chrome://sandbox` in a task-scoped session and run
`agent-browser get text body`. PID namespaces, network namespaces, and Seccomp-BPF
must be enabled. Use `agent-browser doctor` for launch failures.
