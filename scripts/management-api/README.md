# Management API Reference Pipeline

This directory makes the Fern Management API reference reproducible from the
legacy Voximplant HTTP API source.

## Source of truth

- `legacy/input.json` is a vendored snapshot of the old documentation source.
- `management-api-overrides.yml` documents the few places where visible legacy
  examples or descriptions correct the formal type field.
- Live Management API runners remain smoke/regression tools. They do not replace
  the legacy docs contract.

## Commands

```bash
npm run api-ref:management:build
npm run api-ref:management:audit
npm run api-ref:management:check-generated
```

`check-generated` rebuilds `fern/apis/management-api/openapi.yml` and
`fern/docs/pages/api-reference/management-api/errors.mdx`, materializes the two
Authorization pages from the shared body partial, runs the static audit, and
fails if the generated files are not committed.

## Automated snapshot updates

`Import Reference Snapshot` accepts a commit from the `management-api` or
`sdk-web-v5` branch in the private `voximplant/fern-reference-inputs` repository.
On protected `main`, the `reference-import` environment supplies
`REFERENCE_INBOX_READ_KEY`, a read-only deploy key for the inbox. The workflow
checks the manifest and snapshot before running the existing generators.
Manual imports default to dry-run. The inbox relay also uses dry-run until its
`fern-import` environment variable `LIVE_SOURCES` includes the source ID.

GitLab exporters use a token scoped exclusively to the inbox. The inbox
environment stores `FERN_DISPATCH_TOKEN` with Actions write access to
`fern-docs`. If a push succeeds but the production dispatch fails, run
`Publish Production Docs` on `main` to publish the committed changes.

### Legacy direct SSH update

`Update Management API` reads the root `input.json` from GitLab
`sites/http-api-doc` on `master`. Preview and production builds continue to
use the committed snapshot. The sync runs from protected `main` and uses the
`management-api-sync` GitHub Environment. Limit deployment branches for this
environment to `main` and configure:

| GitHub Actions setting | Value |
| --- | --- |
| Secret `MANAGEMENT_API_GITLAB_DEPLOY_KEY` | Private half of a read-only deploy key enabled only on the source project |
| Variable `MANAGEMENT_API_GITLAB_KNOWN_HOSTS` | Independently verified SSH known_hosts line for git.zingaya.com |

Allow fast-forward pushes by Actions under the main-branch rules. On the first
manual run, leave `dry_run` checked to verify GitLab SSH access and validate the
snapshot without publishing. Uncheck it to push a validated change to `main`
and explicitly dispatch `Publish Production Docs` with the built-in Actions
token. VoxEngine uses the same dispatch after its push. If dispatch fails after
the push, run `Publish Production Docs` on `main` from the Actions tab.

After a successful publication and an unchanged run, add the schedule at
07:00 UTC. Failures use the existing Slack notifier.

Run the migration gate tests with
`node --test scripts/management-api/test-migration.mjs`. If an update requires a
layout, redirect or override fix, merge the fix through a regular PR and rerun
the sync. Disable the sync before reverting a published snapshot and re-enable
it after correcting the cause.
