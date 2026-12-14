# ~/.\*

A chezmoi-managed setup for exactly two machines:

- a main macOS machine
- an Ubuntu VPS named `box`

## Shells

macOS and `box` use Zsh for interactive sessions. `box` keeps Bash installed for scripts and recovery. `.profile` owns shared exported environment, and `.zshrc` loads `~/.config/shell/interactive.sh` for aliases and functions. User-invoked workflows live in `~/.config/mise/tasks/`; run them with `mise run`, for example `mise run cert:check example.com` or `mise run agents:status`. `~/.local/bin` remains on `PATH` for installed CLI tools.

Starship supplies the prompt. Zsh uses native completion, vi editing, `zsh-autosuggestions`, and `zsh-syntax-highlighting`. Atuin owns Ctrl-R in Zsh and syncs encrypted history to the self-hosted service on `box`; autosuggestions try Atuin's local history, then completion. Tab offers mise task names and declared argument choices. Fzf keeps Ctrl-T and Alt-C, and zoxide provides `cd` and `cdi`.

After the Atuin server is deployed, register on the first machine with `atuin register -u <username> -e <email>`, then save the generated key from `atuin key` in a password manager. On the second machine, run `atuin login -u <username>` and `atuin sync`.

## Fresh machine setup

On first apply, `chezmoi` prompts for the passphrase for [`key.txt.age`](./key.txt.age) and writes the decrypted key to `~/.config/chezmoi/key.txt` via [`run_onchange_before_decrypt-private-key.sh.tmpl`](./run_onchange_before_decrypt-private-key.sh.tmpl).

### macOS main machine

1. Install Xcode Command Line Tools.

```bash
xcode-select --install
```

2. Install Homebrew before the first apply.

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

This repo runs `brew bundle` during apply through [`run_onchange_01_install-homebrew.sh.tmpl`](./run_onchange_01_install-homebrew.sh.tmpl). It does not install Homebrew for you.

3. Make sure GitHub SSH access works.

[`.chezmoiexternal.toml`](./.chezmoiexternal.toml) pulls external repos via `git@github.com:...`, even if the main repo is cloned over HTTPS.

4. Install `chezmoi`.

```bash
brew install chezmoi
```

5. Initialize and apply the repo.

```bash
chezmoi init --apply git@github.com:tifandotme/dotfiles.git
```

If you prefer HTTPS for the main repo, that also works:

```bash
chezmoi init --apply https://github.com/tifandotme/dotfiles.git
```

### Ubuntu VPS

Tested on Ubuntu 24.04 and 26.04. Docker, the `~/projects` XFS image and service data are not part of the dotfiles; set them up from the box repo.

1. As root, create the user with passwordless `sudo`, and set the hostname. The `box` scripts check the hostname and call `sudo -n`.

```bash
hostnamectl set-hostname box
useradd -m -s /bin/bash -G sudo eddies
echo 'eddies ALL=(ALL) NOPASSWD:ALL' >/etc/sudoers.d/eddies
install -d -o eddies -g eddies -m 700 /home/eddies/.ssh
install -o eddies -g eddies -m 600 ~/.ssh/authorized_keys /home/eddies/.ssh/
```

2. As `eddies`, install the build tools Homebrew needs, then Homebrew. Ubuntu images already ship `curl` and `git`. This repo runs `brew bundle` during apply but does not install Homebrew.

```bash
sudo apt update && sudo apt install -y build-essential
NONINTERACTIVE=1 /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
eval "$(/home/linuxbrew/.linuxbrew/bin/brew shellenv)"
```

Keep `brew` on `PATH` for the first apply; otherwise apply skips `brew bundle` and then fails to set the login shell.

3. Install `chezmoi` with the official installer, then initialize and apply the repo. Apply asks for the passphrase of [`key.txt.age`](./key.txt.age).

```bash
sh -c "$(curl -fsLS https://get.chezmoi.io)" -- -b "$HOME/.local/bin"
~/.local/bin/chezmoi init --apply https://github.com/tifandotme/dotfiles.git
```

Use `git@github.com:tifandotme/dotfiles.git` instead if GitHub SSH works on the host, for example through `ssh -A`.

4. Join the tailnet and apply again. Apply installs Tailscale but skips the `~/projects` portal until the node is logged in.

```bash
sudo tailscale up
~/.local/bin/chezmoi apply
```

On Ubuntu, `chezmoi` skips the macOS-only files. Host-specific files for `box` still apply. Apply installs Zsh from the Brewfile, adds it to `/etc/shells` and sets it as the login shell. Open a new SSH session to start Zsh. Keep `/bin/bash` installed for scripts and recovery.

Open a new terminal session after bootstrap so new tools and shell config are on your path.
