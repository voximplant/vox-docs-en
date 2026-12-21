# Voximplant documentation 3.0

Welcome to the next generation of Voximplant docs! We are currently migrating our platform, Voice AI orchestration, and SDK guides to an open-source, **Fern-powered** experience.

**Status:** Under active construction.

---

## The evolution of our docs
* **Docs 1.0:** Trapped in an in-house admin panel. *(We don't talk about Docs 1.0).*
* **Docs 2.0:** Markdown on GitLab. *(Getting warmer).*
* **Docs 3.0:** Open-source, GitHub-hosted, and powered by Fern. *(You are here).*

---

## What's inside
* **CPaaS docs:** Everything you need to build cloud communications.
* **Voice AI orchestration:** Connecting LLMs to real-time voice.
* **SDKs:** Native tools for web, mobile, and server-side integration.

*Stay tuned — proper contribution guidelines and shiny new docs are incoming soon!*

---

## Commit naming

This repository commits should comply to **conventional commits** format, used in the previous version of the docs, for example:

```
docs(section): [TASK-123] do something
```

## Management API v.2 reference

The reference uses the production Swagger **Public** group. The checked-in snapshot was imported from `platform-api-v2` release `v0.0.128` after confirming the contract matched the tested node90 snapshot. To refresh after an API release, run:

```shell
node scripts/management-api-v2/import-public-openapi.mjs https://platform-api-v2.node13.mx.voximplant.net/v3/api-docs/public
npm run api-ref:management-v2:test
```

The importer keeps the typed `/v2/` operations and their referenced schemas. It excludes the legacy `/platform_api/**` proxy and does not use Swagger's **Full** group.

## Fern publishing

The staging instance is `voximplant-new.docs.buildwithfern.com`. The existing production instance is `voximplant.docs.buildwithfern.com`, with `docs.voximplant.ai` as its custom domain.

1. Add a Voximplant organization `FERN_TOKEN` to the repository Actions secrets for PR previews, staging, and live link checks. Add `POSTHOG_PREVIEW_API_KEY` only when previews and staging should report to a separate PostHog project.
2. Create the `docs-production` Actions environment for `main` and add `FERN_TOKEN` and the production `POSTHOG_API_KEY`. Set the environment's deployment branch restrictions and reviewer requirements before enabling release jobs.
3. Run **Publish Staging Docs** from `main`. Verify the sitemap, redirects and fragments, search, Ask AI, and the signup link. Record the last published production revision for rollback.
4. Disable production publishing and any production dispatchers in `voximplant/fern-docs`. Set `DOCS_PRODUCTION_ENABLED=true` here. Run **Publish Production Docs** from `main` with the full reviewed SHA. The workflow publishes to the current production instance and uses the existing domain binding.
5. Check the production URL, redirects, Ask AI, and PostHog events. Set `DOCS_PRODUCTION_AUTO_PUBLISH=true` if subsequent `main` updates should publish automatically.

For rollback, pause publishing in this repository and publish the recorded revision from `fern-docs` to the same Fern instance. Keep the two production publishers mutually exclusive. If using the Fern Dashboard to connect the repository for the editor, check its deploy-on-push behavior before enabling GitHub Actions publishing.

For reference updates, enable `DOCS_VOXENGINE_UPDATES_ENABLED=true` after moving the schedule from `fern-docs`. Protect the history of `main` and allow fast-forward writes by the automation. Configure `REFERENCE_INBOX_READ_KEY` in the `reference-import` environment. In `fern-reference-inputs`, retarget the forwarding workflow and grant its `FERN_DISPATCH_TOKEN` access to dispatch Actions in this repository. Validate dry runs before enabling `DOCS_REFERENCE_WRITES_ENABLED=true` and switching the inbox to live mode. For the direct Management API sync, configure `MANAGEMENT_API_GITLAB_DEPLOY_KEY` and the `MANAGEMENT_API_GITLAB_KNOWN_HOSTS` variable in `management-api-sync`.

Use `SLACK_WEBHOOK_URL` and `DOCS_SLACK_NOTIFICATIONS_ENABLED=true` to activate failure alerts. `DOCS_SLACK_MENTION` optionally identifies the Slack user to mention on reference update failures.
