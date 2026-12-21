#!/usr/bin/env bash
set -euo pipefail

inbox="$GITHUB_WORKSPACE/inbox"
if [[ "$(git -C "$inbox" rev-parse HEAD)" != "$INBOX_COMMIT" ]]; then
  echo 'Skipped superseded snapshot'
  exit 0
fi

prepare() {
  npm ci
  node scripts/reference-import.mjs prepare "$SOURCE" "$inbox"
  case "$SOURCE" in
    management-api)
      bash scripts/management-api/prepare-sync.sh "$inbox/snapshot.json"
      ;;
    sdk-web-v5)
      git diff --quiet && return 0
      git show HEAD:scripts/sdk-reference/voxdoc/reports/web.json > "$RUNNER_TEMP/web-before.json"
      node scripts/sdk-reference/voxdoc/generate.mjs --platform web
      node scripts/sdk-reference/integrate.mjs
      node scripts/reference-import.mjs check-web-routes "$RUNNER_TEMP/web-before.json"
      npm run api-ref:sdk:check
      npm run api-ref:sdk:test
      npm run docs:links
      git add -- scripts/sdk-reference/voxdoc/input/web.json \
        scripts/sdk-reference/voxdoc/input/web-source.json \
        scripts/sdk-reference/voxdoc/reports/web.json \
        fern/docs/pages/api-reference/websdk5 fern/docs.yml
      ;;
  esac
  if ! git diff --quiet || [[ -n "$(git ls-files --others --exclude-standard)" ]]; then
    echo 'Reference import changed files outside the allowlist' >&2
    return 1
  fi
}

for attempt in 1 2; do
  prepare
  printf 'Source **%s**, inbox commit `%s`.\n' "$SOURCE" "$INBOX_COMMIT" >> "$GITHUB_STEP_SUMMARY"
  if git diff --cached --quiet; then
    echo 'Reference snapshot is already current'
    exit 0
  fi
  git diff --cached --stat
  if [[ "$DRY_RUN" == true ]]; then
    echo 'Dry run passed' >> "$GITHUB_STEP_SUMMARY"
    exit 0
  fi

  latest="$(git -C "$inbox" ls-remote origin "refs/heads/$SOURCE")"
  if [[ "${latest%%$'\t'*}" != "$INBOX_COMMIT" ]]; then
    echo 'Skipped superseded snapshot'
    exit 0
  fi
  base="$(git rev-parse HEAD)"
  git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit -m "Update $SOURCE reference from inbox $INBOX_COMMIT"
  if git push origin HEAD:refs/heads/main; then
    printf 'Pushed Fern commit `%s`.\n' "$(git rev-parse HEAD)" >> "$GITHUB_STEP_SUMMARY"
    if [[ "$DOCS_PRODUCTION_ENABLED" == true && "$DOCS_PRODUCTION_AUTO_PUBLISH" == true ]]; then
      gh api "repos/$GITHUB_REPOSITORY/dispatches" -f event_type=docs-reference-updated
    fi
    exit 0
  fi
  git fetch --no-tags origin refs/heads/main
  if [[ "$attempt" == 2 || "$(git rev-parse FETCH_HEAD)" == "$base" ]]; then
    echo 'Validated snapshot could not be pushed to main' >&2
    exit 1
  fi
  git reset --hard FETCH_HEAD
done
