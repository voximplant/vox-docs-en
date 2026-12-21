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
Manual imports default to dry-run. They can write to `main` once the repository
variable `DOCS_REFERENCE_WRITES_ENABLED` is set to `true`. Keep `LIVE_SOURCES`
empty in the inbox's `fern-import` environment until the dry-run succeeds.

For the repository cutover, update the inbox relay to dispatch to
`voximplant/vox-docs-en` and grant its `FERN_DISPATCH_TOKEN` Actions write access
to the new repository. GitLab exporters continue to write only to the inbox.
Restrict the `reference-import` environment to `main`. Configure a ruleset that
prevents deleting or force-pushing `main` and allows fast-forward Actions writes.

The updater requests a production build only when both `DOCS_PRODUCTION_ENABLED`
and `DOCS_PRODUCTION_AUTO_PUBLISH` are `true`. If dispatch fails after the
snapshot is pushed, run `Publish Production Docs` on `main` with the reviewed
full `main` SHA.

### Legacy direct SSH update

`Update Management API` reads the root `input.json` from GitLab
`sites/http-api-doc` on `master`. The sync runs from protected `main` and uses the
`management-api-sync` GitHub environment. Limit deployment branches to `main`
and configure the following settings.

| GitHub Actions setting | Value |
| --- | --- |
| Secret `MANAGEMENT_API_GITLAB_DEPLOY_KEY` | Private half of a read-only deploy key enabled only on the source project |
| Variable `MANAGEMENT_API_GITLAB_KNOWN_HOSTS` | Independently verified SSH known_hosts line for git.zingaya.com |

Use the inbox workflow for routine updates. Direct SSH requires a runner with
access to the GitLab host. Start with `dry_run` checked to verify connectivity
and validate the snapshot. Clear it to update `main` after enabling reference
writes. Configure `DOCS_SLACK_NOTIFICATIONS_ENABLED` and the `SLACK_WEBHOOK_URL`
secret when the Slack destination is ready.

Run the migration gate tests with
`node --test scripts/management-api/test-migration.mjs`. If an update requires a
layout, redirect or override fix, merge the fix through a regular PR and rerun
the sync. Disable the sync before reverting a published snapshot and re-enable
it after correcting the cause.
