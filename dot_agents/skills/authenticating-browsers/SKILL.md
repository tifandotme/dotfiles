---
name: authenticating-browsers
description: "Copies site logins from Helium for Agents into headless agent-browser sessions on Mac and Box. Use when a site needs sign-in, a captcha, or the user's approval, when a task needs the user's signed-in browser, or when diagnosing Chrome's AppArmor sandbox on Box."
---

# Authenticated browsing

Load the `agent-browser` skill and run `agent-browser skills get core` before
browser commands. Use its task-scoped sessions and snapshot workflow.

Use a headless session of your own, in the Chrome that `agent-browser install` downloads. Drive Helium for Agents (visible, CDP port 9222) only to hand the user a sign-in, captcha, or approval, to copy a login, when the user asks, or when the task needs their live signed-in session.

**Never automate X or Reddit while signed in**, because the user's accounts could be banned. This covers copied logins, saved sessions, and driving Helium for Agents on those sites.

## Get a login

Logins live in Helium for Agents on the Mac. Copy one site's into your headless session with the same command on Mac and Box:

```bash
mise run browser:login https://windmill.hadl.ai/
```

It opens the page and prints the session name. To load a session you already have, pass its name as the second argument. Confirm that the page shows a signed-in user, then pass `--session NAME --restore` on later commands so the login survives a closed browser.

When the page is signed out, no login is found, or a captcha or approval appears, run the command with `--sign-in`. Ask the user to finish in Helium for Agents, wait for confirmation, then run it without the flag. If the user is away or the Mac is unreachable, stop and report the site and what is waiting.

Keep cookies and state files out of logs, screenshots, and artifact directories. A signed-in session does not authorize changes to the site's data.

When a site blocks the headless browser (a challenge, a 403, or a block page), close it and reopen the same session headed: `agent-browser --session NAME --headed --restore open URL`. `browser:login` reports success on a blocked page, so check what loaded. On `box`, headed needs `$DISPLAY`, which only threads on the `box` runner have. If the block remains, stop and report it.

On `box`, copy a login only for a site your task names, and never for banking, email, or Google accounts.

## Drive Helium for Agents from Box over SSH

For the cases listed at the top, run commands through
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
