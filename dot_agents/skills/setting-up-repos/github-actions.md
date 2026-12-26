# GitHub Actions

Start from this CI workflow, and replace the check steps:

```yaml
name: CI

on:
  push:
    branches: [master]
  pull_request:

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

jobs:
  check:
    name: Check
    runs-on: ubuntu-26.04
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@<sha> # <version>

      # Installs mise and the tools pinned in mise.toml
      - uses: jdx/mise-action@<sha> # <version>

      - name: Test
        run: mise run <task>
```

In a Vite+ repo, replace the `mise` and test steps with these:

```yaml
# Installs Node from .node-version and Bun from package.json
- uses: voidzero-dev/setup-vp@<sha> # <version>
  with:
    run-install: false

- name: Install dependencies
  run: vp install --frozen-lockfile

- name: Check formatting, lint, and types
  run: vp check

- name: Test
  run: vp test run
```

`setup-vp` replaces `setup-node` and `setup-bun`; leave its version inputs unset. Use the `package.json` script instead when the repo defines its own, such as `vp run check`. A JS repo without Vite+ keeps its current setup.

## Every workflow

- **Actions**: pin each outside action to a full commit SHA with its version in a comment. Get both from the latest release: `gh release view -R <owner/repo> --json tagName`, then `gh api repos/<owner/repo>/commits/<tag> --jq .sha`.
- **Runner**: a numbered Ubuntu image, the same one the other repos use.
- **Limits**: set `permissions` to the least the jobs need, `timeout-minutes` on every job, and `concurrency`. PR checks cancel older runs. Anything that deploys or writes uses `cancel-in-progress: false`.
- **Checks**: run the same command people run locally, so CI and local results match. Install from the frozen lockfile.
- **Versions**: read them from the file that owns them (`.node-version`, `package.json`, `mise.toml`, `versions.env`).
- **Paths**: in a repo with several parts, filter by `paths`, and include the workflow file itself.
- **Inputs**: pass `inputs`, `github.head_ref`, and other outside text to scripts through `env`.
- **Comments**: one or two lines, only for a reason the YAML cannot show.
- **Reuse**: move steps shared by several workflows to `.github/actions/<name>/action.yml`.

## Credentials

- Use OIDC (`id-token: write`) where the service supports it, such as Tailscale and Google Cloud.
- App secrets live in the repo, encrypted with dotenvx; `DOTENV_PRIVATE_KEY` is the GitHub secret that opens them.
- Settings that are not secret go in `vars`.

## Deploys

- Staging may deploy on push to `master`.
- Production starts by hand with `workflow_dispatch`, from `master`. When the tool can show a plan, offer `plan` and `apply`, and default to `plan`.
- After a deploy, check the live service, such as the version it reports. A successful deploy command is not proof.

Done when `actionlint -ignore 'label "ubuntu-26.04" is unknown'` passes (1.7.12 predates that image), every `uses:` line has a full SHA (local `./` actions excepted), and the workflow has run once on GitHub. When running it would deploy or write, ask first.
