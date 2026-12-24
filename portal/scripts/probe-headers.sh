#!/usr/bin/env bash
# The security headers a running portal sends (titan-ops architecture/security-headers.md#security-headers), on the page, a
# client-side route, a script, the icon, config.json and a missing script, which nginx answers with 404.
# Usage: bash probe-headers.sh <base url> <API origin> <Keycloak origin>; exit 1 on a missing header.
set -uo pipefail
base="$1" api="$2" auth="$3"
failed=0

expect() { # <path> <headers> <pattern>
  if ! printf '%s\n' "$2" | grep -qiE "$3"; then
    echo "FAIL  $1 has no $3"
    failed=1
  fi
}

page="$(curl -fsS "$base/")"
asset="$(printf '%s' "$page" | grep -oE '/assets/[^"]+\.js' | head -1)"
icon="$(printf '%s' "$page" | grep -oE '/favicon-[^"]+\.png' | head -1)"
if [ -z "$asset" ] || [ -z "$icon" ]; then
  echo "FAIL  the page names no script or no icon"
  exit 1
fi

for path in / /some/route "$asset" "$icon" /config.json /assets/missing.js; do
  headers="$(curl -sS -o /dev/null -D - "$base$path" | tr -d '\r')"
  expect "$path" "$headers" '^strict-transport-security: max-age=31536000$'
  expect "$path" "$headers" '^x-content-type-options: nosniff$'
  expect "$path" "$headers" '^referrer-policy: strict-origin-when-cross-origin$'
  expect "$path" "$headers" '^x-frame-options: SAMEORIGIN$'
  expect "$path" "$headers" "^content-security-policy: .*script-src 'self' 'sha256-[^']+' https://static.cloudflareinsights.com;"
  expect "$path" "$headers" "^content-security-policy: .*connect-src 'self' $api $auth;"
  expect "$path" "$headers" "^content-security-policy: .*frame-ancestors 'self';"
done
# The locations keep their own cache rules beside them.
expect /config.json "$(curl -fsS -o /dev/null -D - "$base/config.json" | tr -d '\r')" '^cache-control: no-store$'
expect "$asset" "$(curl -fsS -o /dev/null -D - "$base$asset" | tr -d '\r')" '^cache-control: public, immutable$'

if [ "$failed" = 0 ]; then echo "PROBE_RESULT=PASS"; else echo "PROBE_RESULT=FAIL"; fi
exit "$failed"
