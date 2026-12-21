# Documentation checks

Use incoming/outgoing for call direction, STT or speech-to-text, and TTS or text-to-speech. Preserve actual API symbols and code identifiers. Use uppercase environment variable names for secrets, never put secret values in documentation. Verify crosslinks and fragments locally.

Author pages live under `fern/pages/` and use MDX. Generated reference pages live under `fern/docs/pages/api-reference/`. Preserve canonical route slugs and old anchors; add direct redirects when moving public pages. The API Reference snapshot and its generators were ported from `voximplant/fern-docs` commit `266c26bfa63b35e736acd3f2ffe4b1793043dcec`.

Run `npm ci`, `npm run check:author`, and `npm run check:reference`. The style linter checks author prose. The fragment validator checks routed author and reference MDX. Fern checks the entire site with `broken-links: error` and uses `FERN_TOKEN` for live missing-redirect checks when configured. Without the token, the static check still runs.

## Reference generation

- VoxEngine inputs: `typings/voxengine.d.ts` and `scripts/voxengine/api-reference/voxengine-reference.config.yml`. Run `npm run api-ref:voxengine`, then `npm run api-ref:voxengine:validate`.
- Management API input: `scripts/management-api/legacy/input.json`. Run `npm run api-ref:management:build`, then `npm run api-ref:management:audit`.
- Client SDK inputs: `scripts/sdk-reference/`. Run `npm run api-ref:sdk`, `npm run api-ref:sdk:check`, and `npm run api-ref:sdk:test`.

Edit generator inputs and implementation, then regenerate. Generated MDX, OpenAPI, and generated navigation blocks should not receive hand edits. Keep the existing `api-reference` URL prefix and preserve legacy `reference` URLs through redirects. PR checks validate checked-in snapshots. Publishing and the reference update workflows are opt-in. See the Fern publishing section in Readme.md for activation and rollback.
