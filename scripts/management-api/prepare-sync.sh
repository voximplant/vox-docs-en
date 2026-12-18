#!/usr/bin/env bash
set -euo pipefail

candidate="$1"
snapshot=scripts/management-api/legacy/input.json
allowed=(
  "$snapshot"
  fern/apis/management-api/openapi.yml
  fern/docs/pages/api-reference/management-api/errors.mdx
)

if cmp -s "$candidate" "$snapshot"; then
  echo 'Management API snapshot is current.'
  exit 0
fi

node scripts/management-api/validate-sync-input.mjs "$candidate"
baseline="$(mktemp)"
trap 'rm -f -- "$baseline"' EXIT
cp "$snapshot" "$baseline"
cp "$candidate" "$snapshot"

npm run api-ref:management:build
npm run api-ref:management:audit -- "$baseline"
npm run check
npm run docs:links
npm run fern -- check

git add -- "${allowed[@]}"
if ! git diff --quiet || [[ -n "$(git ls-files --others --exclude-standard)" ]]; then
  echo "::error::Sync changed files outside the Management API allowlist."
  exit 1
fi

# Rebuild once more against the staged outputs to verify reproducibility.
npm run api-ref:management:check-generated
git diff --cached --stat
