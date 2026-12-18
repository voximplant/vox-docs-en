# VoxEngine API Reference Pipeline

This folder contains the full generation pipeline for the Fern-native
VoxEngine API Reference. The goal is to keep `typings/voxengine.d.ts` as the
source of truth for signatures while keeping human-friendly page structure,
navigation, related guides, and selected provider payload details in a small
curated layer.

Run the pipeline from the repository root:

```bash
npm run api-ref:voxengine
```

The command rewrites generated MDX pages under
`fern/docs/pages/api-reference/voxengine/`, updates the generated navigation
fragment at `fern/docs/pages/api-reference/voxengine/_nav.yml`, and replaces
the VoxEngine section inside `fern/docs.yml`.

The generator intentionally preserves:

- `fern/docs/pages/api-reference/voxengine/overview.mdx`
- any generated `.mdx` file containing `<!-- keep: manual -->`

Do not hand-edit generated MDX pages for durable API Reference UX changes.
Make the change in `voxengine-reference.config.yml`, the parser, the reference
model, or the renderer, then regenerate.

## Folder Layout

```text
scripts/voxengine/api-reference/
  build-voxengine-mdx.mjs
  voxengine-reference.config.yml
  README.md
  TODO.md
  lib/
    voxengine-ast.mjs
    reference-model.mjs
    mdx-renderer.mjs
    jsdoc-to-mdx.mjs
```

## Pipeline Flow

```text
typings/voxengine.d.ts
  -> lib/voxengine-ast.mjs
  -> VoxEngine IR
  +  voxengine-reference.config.yml
  -> lib/reference-model.mjs
  -> lib/mdx-renderer.mjs
  -> generated MDX, _nav.yml, docs.yml VoxEngine nav
```

## File Responsibilities

### `build-voxengine-mdx.mjs`

CLI entrypoint. It wires the pipeline together:

- reads `typings/voxengine.d.ts`
- reads `voxengine-reference.config.yml`
- builds the parser IR
- builds the reference model
- renders MDX pages and navigation
- removes stale generated pages
- writes generated pages, `_nav.yml`, and the VoxEngine block in `fern/docs.yml`

If a future maintainer needs to change where generated pages are written or how
the docs navigation is updated, start here.

### `lib/voxengine-ast.mjs`

Parser layer. It uses `ts-morph` to turn `voxengine.d.ts` into a plain JSON-like
Intermediate Representation (IR). The renderer should not depend on `ts-morph`
directly.

This file owns API facts that can be derived from the typings:

- classes, namespaces, enums, interfaces, functions, type aliases, and
  namespace `const` catalogs (`ASRModelList.Deepgram.nova2_phonecall`)
- method signatures, overloads, parameters, return types, and properties
- JSDoc extraction hooks for descriptions, examples, params, returns, events,
  deprecation, and private markers
- inherited class methods
- inherited interface fields and methods
- private event interfaces such as `_CallEvents` and connector-specific event
  payload maps
- slug map generation for internal cross-links

Add parser logic here only when the data exists in `voxengine.d.ts` but is not
yet exposed in the IR.

### `voxengine-reference.config.yml`

Curated presentation config. This is the main file to edit when the generated
reference needs better human UX but the raw TypeScript declarations are already
correct.

It currently owns:

- thematic navigation groups, such as `Runtime and modules`,
  `Calls and telephony`, and `Voice AI`
- treatments for empty branded classes (`emptyTypePages`: `see-also` or `redirect`)
- consolidated page definitions for `Call`, `Grok`, and `Inworld`
- page intros and usage copy that cannot be inferred from typings
- related guide cards rendered with Fern `<CardGroup>` / `<Card>`
- section composition rules, for example combining namespace functions, client
  methods, parameter interfaces, event enums, and related enums on one page
- provider payload metadata for generic `data: Object` fields

Keep this config deterministic and reviewable. Prefer small, explicit entries
over clever inference when the goal is editorial structure.

### `lib/reference-model.mjs`

Composition layer. It joins the parser IR with the curated config and produces
the model consumed by the renderer.

This file owns presentation decisions that need both API facts and curated
rules:

- resolving symbol names from config to IR nodes
- identifying consolidated pages
- identifying symbols consumed by consolidated pages so duplicate nav entries
  can be hidden
- building configured navigation from curated groups
- exposing provider payload metadata to the renderer

If a page needs to combine several API symbols into one MDX file, implement the
symbol resolution/model behavior here and keep the renderer focused on output.

### `lib/mdx-renderer.mjs`

Output layer. It converts the reference model and IR nodes into Fern MDX and
navigation objects.

This file owns:

- page frontmatter
- class, namespace, enum, function, interface, and type alias rendering
- consolidated page rendering
- `<ParamField>`, `<CardGroup>`, `<Card>`, `<Icon>`, `<Tabs>`, and `<Warning>`
  output
- event payload rendering from private event interfaces
- provider payload enrichment for `data: Object`
- MDX-safe JSX attribute escaping
- fallback alphabetical navigation when no curated config is provided

Avoid adding parser or business logic here. If the renderer needs data that
does not exist yet, expose it from `voxengine-ast.mjs` or `reference-model.mjs`.

### `lib/jsdoc-to-mdx.mjs`

JSDoc normalization layer. It turns HTML-flavored JSDoc from
`voxengine.d.ts` into MDX-safe Markdown.

It owns:

- HTML-to-Markdown cleanup for links, `<br>`, `<b>`, code tags, and simple
  wrappers
- internal cross-reference linking via the parser slug map
- MDX hazard escaping outside code spans and fenced code blocks
- JSDoc tag extraction
- example rendering

Use this file for JSDoc text cleanup only. Do not put page layout decisions
here.

## How To Add Another Consolidated Page

1. Run `npm run api-ref:voxengine` on a clean branch to confirm the generator is
   currently idempotent.
2. Inspect the target symbols in `typings/voxengine.d.ts` or by reading the
   generated page output.
3. Add or update a `pages:` entry in `voxengine-reference.config.yml`.
4. Add `relatedGuides`, `contents`, and `sections` for the page.
5. If the needed data already exists in the IR, only the config should change.
6. If the needed data exists in `voxengine.d.ts` but not in the IR, extend
   `lib/voxengine-ast.mjs`.
7. If the page needs a new kind of section composition, extend
   `lib/reference-model.mjs` and `lib/mdx-renderer.mjs`.
8. Regenerate and review the generated MDX diff.
9. Run the validation checklist below.

## Provider Payload Enrichment

Some connector events expose a generic `data: Object` because the exact payload
comes from a partner API. For these, add an entry under `providerPayloads` in
`voxengine-reference.config.yml`.

Use the VoxEngine event value as the key:

```yaml
providerPayloads:
  Grok.VoiceAgentAPI.ConversationItemInputAudioTranscriptionCompleted:
    partnerEvent: conversation.item.input_audio_transcription.completed
    docsUrl: https://...
    description: Audio transcription for the user's input has been completed.
    fields:
      - name: event_id
        type: string
        description: Unique event identifier.
    example:
      event_id: event_2122
```

The renderer will keep the original `data` field and add nested
`data.<field>` details plus an optional JSON example.

If the provider schema is uncertain, prefer a short `description` and a
`docsUrl` over inventing fields.

### Opaque object fields

When a public interface property is typed only as `Object`, add reviewed nested
fields under `objectFieldPayloads`. Keys use the full interface and property
name, for example `XAI.RealtimeTTSPlayerParameters.connectionParameters`.
Each entry requires provider documentation, source checks, and a `fields` list;
the generator renders those fields beneath the parent property without changing
the upstream `voxengine.d.ts` declaration.

Method payload metadata may provide either one `example` or an `examples` list.
Each `examples` entry has a short `title` and a JSON-serializable `value`, which
is useful when one `Object` parameter accepts several distinct message shapes.

## Validation Checklist

Run these before opening or updating a PR:

```bash
npm run api-ref:voxengine
git diff --check
node node_modules/fern-api/cli.cjs check --warnings
npm run api-ref:voxengine:test-payloads
npx eslint "scripts/voxengine/api-reference/**/*.mjs"
```

Notes:

- `npm run check` uses `scripts/fern-cli.sh`, which may fail on Windows if the
  shell script has CRLF line endings. Running the Fern CLI directly through
  Node avoids that local shell issue.
- The full `npm run lint` currently includes example files outside this
  generator and may report pre-existing issues unrelated to this pipeline.
- `fern check --warnings` currently reports Management API warnings that are
  outside the VoxEngine API Reference generator. It should still report
  `0 errors`.
- `npm run api-ref:voxengine:test-payloads` validates that curated provider
  payload metadata still maps to real `voxengine.d.ts` enum values, renders into
  generated MDX, and points to reachable partner docs pages containing expected
  source tokens. Set `VOXENGINE_PAYLOAD_SKIP_URLS=1` only for offline local
  debugging.

## Maintenance Rules

- Treat `typings/voxengine.d.ts` as immutable upstream input.
- Treat generated MDX as disposable output.
- Keep editorial structure in `voxengine-reference.config.yml`.
- Keep parser facts in `lib/voxengine-ast.mjs`.
- Keep composition decisions in `lib/reference-model.mjs`.
- Keep MDX formatting and Fern component output in `lib/mdx-renderer.mjs`.
- Keep JSDoc cleanup in `lib/jsdoc-to-mdx.mjs`.
- Preserve idempotency: running `npm run api-ref:voxengine` twice should not
  create a new diff.

### Fern component anchors

The two XAI page configurations enable `componentHeadingAnchors: true`.
Current Fern supplies canonical IDs for icon headings and Accordion titles.
The renderer therefore omits the matching explicit anchor and keeps qualified
and historical aliases. The generated-output validator checks this contract
only on opted-in pages; preview verification must also check every rendered ID
for duplicates. After upgrading Fern, verify actual preview markup before
changing this option or migrating other pages.
