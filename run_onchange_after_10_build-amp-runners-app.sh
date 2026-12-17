#!/usr/bin/env bash

# Build ~/Applications/Amp Runners.app, the LaunchAgent's own process for the Amp runners.
# macOS checks privacy permissions (Accessibility, Screen Recording) against a launchd job's own process,
# and every process the job starts inherits it, including the tmux server. Without this launcher,
# `bash -c` replaces itself with its last command, so the check lands on whichever mise build ran it.

set -Eeuo pipefail

readonly identifier="com.tifan.amp-runners"
readonly app="$HOME/Applications/Amp Runners.app"

temporary_directory="$(mktemp -d "${TMPDIR:-/tmp}/amp-runners-app.XXXXXX")"
trap 'rm -rf -- "$temporary_directory"' EXIT

bundle="$temporary_directory/Amp Runners.app"
mkdir -p "$bundle/Contents/MacOS"

cat >"$bundle/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
    <key>CFBundleExecutable</key>
    <string>amp-runners</string>
    <key>CFBundleIdentifier</key>
    <string>$identifier</string>
    <key>CFBundleName</key>
    <string>Amp Runners</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>LSBackgroundOnly</key>
    <true/>
  </dict>
</plist>
PLIST

# Spawn the command as a child and wait, never exec: the launcher must stay the job's process.
/usr/bin/clang -Os -o "$bundle/Contents/MacOS/amp-runners" -x c - <<'C'
#include <errno.h>
#include <spawn.h>
#include <stdio.h>
#include <string.h>
#include <sys/wait.h>

extern char **environ;

int main(int argc, char *argv[]) {
	if (argc < 2) {
		fprintf(stderr, "usage: %s command [argument...]\n", argv[0]);
		return 64;
	}
	pid_t pid;
	int error = posix_spawn(&pid, argv[1], NULL, NULL, &argv[1], environ);
	if (error != 0) {
		fprintf(stderr, "%s: %s\n", argv[1], strerror(error));
		return 127;
	}
	int status;
	while (waitpid(pid, &status, 0) < 0) {
		if (errno != EINTR) {
			perror("waitpid");
			return 1;
		}
	}
	return WIFEXITED(status) ? WEXITSTATUS(status) : 128 + WTERMSIG(status);
}
C

# Ad hoc signing pins grants to one build's cdhash; a designated requirement on the identifier alone keeps them across rebuilds.
/usr/bin/codesign -f -s - -i "$identifier" -r="designated => identifier \"$identifier\"" "$bundle"

mkdir -p "$HOME/Applications"
rm -rf -- "$app"
mv "$bundle" "$app"
