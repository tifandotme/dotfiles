#!/usr/bin/env bash
# browser:login must export one site's login only, and refuse URLs a remote shell could run.
set -Eeuo pipefail

task=$(cd "$(dirname "$0")/.." && pwd)/dot_config/mise/tasks/browser/executable_login
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT

printf '#!/bin/sh\necho Darwin\n' >"$scratch/uname"
printf '#!/bin/sh\nexit 0\n' >"$scratch/curl"
cat >"$scratch/agent-browser" <<'FAKE'
#!/bin/sh
[ "$5 $6" = "state save" ] || exit 0
cat >"$7" <<'JSON'
{"cookies":[{"name":"mine","domain":"a.example"},{"name":"dot","domain":".a.example"},{"name":"other","domain":"b.example"},{"name":"suffix","domain":"evila.example"}],
 "origins":[{"origin":"https://a.example"},{"origin":"https://b.example"}]}
JSON
FAKE
chmod +x "$scratch"/*

run() { PATH="$scratch:$PATH" usage_export=true usage_url=$1 bash "$task"; }

got=$(run https://a.example/page | jq -c '[[.cookies[].name], [.origins[].origin]]')
[[ $got == '[["mine","dot"],["https://a.example"]]' ]] || {
	echo "wrong export: $got" >&2
	exit 1
}
# A subdomain gets the parent's dot cookie, not the parent's host-only one.
got=$(run https://www.a.example/ | jq -c '[.cookies[].name]')
[[ $got == '["dot"]' ]] || {
	echo "wrong subdomain export: $got" >&2
	exit 1
}
for good in 'https://a.example/@user' 'https://a.example/s?q=a+b,c' 'https://a.example/a:b;c!d*e'; do
	run "$good" >/dev/null || {
		echo "rejected: $good" >&2
		exit 1
	}
done
for bad in 'http://a.example' "https://a.example/'\$(id)" 'https://a.example/x y'; do
	if run "$bad" >/dev/null 2>&1; then
		echo "accepted: $bad" >&2
		exit 1
	fi
done
for banned in https://x.com https://twitter.com/a https://www.reddit.com https://old.Reddit.com https://reddit.com.; do
	if out=$(run "$banned" 2>&1) || [[ $out != *'No automated logins'* ]]; then
		echo "not refused: $banned" >&2
		exit 1
	fi
done
if run https://c.example >/dev/null 2>&1; then
	echo "exported a site with no login" >&2
	exit 1
fi
echo "browser:login checks passed"
