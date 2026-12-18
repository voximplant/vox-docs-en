# Android v3 and Web v5 reference generation

This adapter reads the SDK teams' VoxDoc JSON trees and generates native Fern MDX,
navigation fragments, an explicit symbol map, and a raw reference-edge audit.

```sh
node scripts/sdk-reference/voxdoc/generate.mjs
node scripts/sdk-reference/voxdoc/generate.mjs --check
node --test scripts/sdk-reference/voxdoc/test.mjs
```

Use `--platform android`, `--platform web`, or a registered id such as
`--platform reactnative-v2` to generate one SDK. Node 20 or newer
is supported. Additional SDKs are described in
[the platform contract](../platforms/contract.mjs) and use this renderer.
Published Web omits `overviewLinks` and `kindIcons`. Android v3 omits
`overviewLinks` and sets `kindIcons`. Regenerate pages; do not hand-edit them.
`source-aliases.json` must list every generated
platform; an empty array is no corrections, and a missing key is an error.
The check command compares every output and flags stale pages. A
generation or check with unresolved SDK links exits nonzero and retains the raw
target in the MDX and report; it never silently converts missing symbols to text
or external links.

## Inputs and provenance

`input/android.json` is `sdks/doc/reference.json` from
`android/android_sdk_v3@9dff724e4c562cc2e3bb9731ad0f6184a558498a` (Android SDK 3.4.0).
`input/web.json` is `packages/websdk/doc/websdk5.ad.json` from
`voximplant-core/websdk@dd1013117e25fb83041b40fa26a73d8471f82a6f` (Web SDK 5.4.0).
The snapshots contain documentation data. Exact SHA-256 checksums and source URLs
are recorded in `reports/{android,web}.json`; update both snapshot and revision
when refreshing a source. No private GitLab access is required to regenerate.

## Coverage and integration

- Android: 619 source symbol occurrences, all 615 original identifiers represented,
  116 pages, and two explicit constructor-overload groups (`AudioFile` and `FileLogger`).
  Each overload retains a signature-hashed anchor; the old `#ctor` links to all overloads together.
  `com.voximplant.android.sdk.logging` is a top-level package. Previously published
  Core Logging URLs redirect to it. `video.effects` and `video.processor` are published too.
- Web: all 1,462 source identifier occurrences / 1,216 unique original identifiers
  represented, including parameter identifiers. Repeated namespace fragments are
  merged. Event payloads, type aliases, errors, since/throws/see metadata, and the
  full supplied changelog are preserved in 320 pages. Web SDK 5.4.0 adds
  `VideoProcessor` and `VideoProcessorAdvancedModel`.
- Reports expose `navigation` as a complete Fern section object, `symbols`,
  `edges`, `coverage`, `stats`, `provenance`, and reviewed source alias corrections.
  The shared SDK orchestrator owns insertion into `fern/docs.yml`.
- Namespace landing pages use `/overview`. Type pages retain the source namespace
  path. Members use explicit IDs. A property and nested type with the same FQDN
  remain distinct; reused source parameter identifiers receive owner-specific
  IDs and retain original aliases, with actual ambiguous lookups failing.
- Overview and module pages group their contents by SDK type and keep those
  routes. Member headings are the On this page targets (`### Name [#anchor]`);
  class pages do not repeat a member index or a parent-module link. Signatures
  and parameter rows link to native reference targets. Web uses source
  `optional` flags and does not receive Kotlin annotations or companion groups.
  Kotlin `?` stays nullable. In this Android export, a direct typed parameter
  without `optional` is required, and `optional: true` is optional. Properties
  whose FQDN contains `.companion_` render in a Companion section, in source order.

## Source issues

`source-aliases.json` records one narrow, evidence-backed correction: two Web
`AnyStreamHelper` return-type links contain a generated `#undefined` fragment. The
type exists as a typedef; its real page is the target. Reports retain both raw
occurrences and the correction reason. There is no generic missing-fragment
fallback.

The supplied Web `VideoRenderer` description incorrectly refers to audio. It is
preserved as source text pending review with the SDK team; successful generation
does not establish semantic accuracy of every upstream description.

Web SDK 5.4.0 marks `AudioProcessingType` deprecated in favor of `AudioProcessingPreset`.
The generator renders that `deprecated` attribute next to the description.
