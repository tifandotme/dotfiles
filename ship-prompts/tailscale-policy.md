Ship this thread's changes to `tifandotme/tailscale-policy`.

1. Commit only this thread's changes. Fetch `origin`, rebase onto `origin/master`, and run `git diff --check`. Run `actionlint .github/workflows/tailscale.yml` when the workflow changed.
2. State the access effect of every change to `grants`, `acls`, `ssh`, `tagOwners`, and `nodeAttrs`, and call out any access it widens.
3. Push directly to `origin/master` without force. Use a PR only if I asked for one. A push does not change the live tailnet policy.
4. Dispatch `Sync Tailscale policy` from `master` with `confirm_apply: true` only when I explicitly ask to apply. Asking to Ship or push is not authorization. The workflow validates and tests the policy before it applies it.
5. Report the shipped commit, the access effect, and, if I asked to apply, the workflow result.
