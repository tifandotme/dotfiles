#!/usr/bin/env bash
# Opt-in integration check on Box before deploying the shim.
set -Eeuo pipefail

root=$(cd "$(dirname "$0")/.." && pwd -P)
shim=$root/dot_local/bin/executable_agent-browser
source_dir=$root/dot_config/systemd/user
# Test slices of its own, so live browser sessions are left alone.
export BOX_BROWSER_SLICE=box-browsertest
units=${XDG_RUNTIME_DIR:?}/systemd/user
parent=$units/$BOX_BROWSER_SLICE.slice
limit=$units/$BOX_BROWSER_SLICE-.slice.d/limit.conf
state=$XDG_RUNTIME_DIR/$BOX_BROWSER_SLICE
if [[ $(hostname) != box || -e $parent || -e $state ]]; then
	printf 'Run on Box; remove a previous test run first\n' >&2
	exit 1
fi

mkdir -p "$(dirname "$limit")"
scratch=$(mktemp -d "$XDG_RUNTIME_DIR/box-browser-test.XXXXXX")
export AGENT_BROWSER_NAMESPACE=box-test-$$
cleanup() {
	systemctl --user stop "$BOX_BROWSER_SLICE.slice"
	rm -f -- "$parent" "$limit"
	rmdir -- "$(dirname "$limit")"
	rm -rf -- "$scratch" "$state" "$XDG_RUNTIME_DIR/agent-browser/namespaces/$AGENT_BROWSER_NAMESPACE"
	systemctl --user daemon-reload
}
trap cleanup EXIT
install_units() {
	cp "$source_dir/box-browser.slice" "$parent"
	cp "$source_dir/box-browser-.slice.d/limit.conf" "$limit"
	systemctl --user daemon-reload
}

a() { bash "$shim" --session a "$@"; }
b() { bash "$shim" --session b "$@"; }
c() { bash "$shim" --session c "$@"; }
group_of() { systemctl --user show "$1" -p ControlGroup --value; }
runners() {
	systemctl --user is-active box-agents-autostart.service
	systemctl --user show box-agents-autostart.service -p ActiveEnterTimestampMonotonic
	tmux list-panes -a -F '#{session_name} #{pane_pid} #{pane_dead}' | grep '^box-amp-'
}

before=$(runners)
install_units
a open 'data:text/html,<title>First</title><button onclick="this.textContent=&quot;Clicked&quot;">Ready</button>'
pid=$(a session info --json | jq -re '.data.pid')
chrome=$(pgrep -P "$pid" -x chrome)
group=$(group_of $BOX_BROWSER_SLICE-1.slice)
[[ $(<"/sys/fs/cgroup$group/memory.max") == 2147483648 ]]
[[ $(<"/sys/fs/cgroup$(group_of $BOX_BROWSER_SLICE.slice)/memory.max") == 4294967296 ]]
grep -Fq "0::$group/" "/proc/$pid/cgroup"
grep -Fq "0::$group/" "/proc/$chrome/cgroup"
children=$(pgrep -P "$chrome" -x chrome)
for child in $children; do
	grep -Fq "0::$group/" "/proc/$child/cgroup"
done

# A second session runs beside the first; a third waits for a free slot.
b open 'data:text/html,<title>Second</title>'
# With both slots taken, closing a session that is not running returns at once.
timeout 10 bash "$shim" --session idle close
grep -Fq "0::$(group_of $BOX_BROWSER_SLICE-2.slice)/" "/proc/$(b session info --json | jq -re '.data.pid')/cgroup"
c open 'data:text/html,<title>Third</title>' >"$scratch/waiter" 2>&1 &
waiter=$!
a find role button click --name Ready
a snapshot -i | grep -F 'button "Clicked"'
a screenshot "$scratch/first.png"
test -s "$scratch/first.png"
b get title | grep -Fx Second
kill -0 "$waiter"
c session info --json | jq -e '.data.active == false'
a close
wait "$waiter" || {
	cat "$scratch/waiter" >&2
	exit 1
}
c get title | grep -Fx Third
b get title | grep -Fx Second
c close
b close

a open about:blank
pid=$(a session info --json | jq -re '.data.pid')
# Crash just the disposable browser daemon, not the shim or a runner.
grep -Fq "0::$group/" "/proc/$pid/cgroup"
kill -KILL "$pid"
b open 'data:text/html,<title>After crash</title>'
c open 'data:text/html,<title>Beside</title>'
b get title | grep -Fx 'After crash'
b close
c close

# A small cap exercises the browser kill path without filling Box's RAM, and the
# other session must survive it.
systemctl --user stop "$BOX_BROWSER_SLICE.slice"
install_units
a open 'data:text/html,<title>Survivor</title>'
printf '[Slice]\nMemoryMax=64M\n' >"$units/$BOX_BROWSER_SLICE-2.slice"
mkdir -p "$units/$BOX_BROWSER_SLICE-2.slice.d"
printf '[Slice]\nMemoryMax=64M\n' >"$units/$BOX_BROWSER_SLICE-2.slice.d/zz-test.conf"
systemctl --user daemon-reload
if b open about:blank >"$scratch/oom" 2>&1; then
	printf 'Expected capped browser to fail\n' >&2
	exit 1
fi
grep -F 'browser ran out of memory; no automatic retry' "$scratch/oom" || {
	cat "$scratch/oom" >&2
	exit 1
}
a get title | grep -Fx Survivor
rm -r -- "$units/$BOX_BROWSER_SLICE-2.slice" "$units/$BOX_BROWSER_SLICE-2.slice.d"
systemctl --user daemon-reload
b open 'data:text/html,<title>Recovered</title>'
b get title | grep -Fx Recovered
b close
a close
[[ $(runners) == "$before" ]]
printf 'Two slots, queueing, crash and OOM recovery passed without restarting either Amp runner.\n'
