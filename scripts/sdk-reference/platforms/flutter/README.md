# Flutter SDK 3.17.0 reference

The shared VoxDoc renderer publishes this SDK. Dart syntax, parameter labels, changelog version anchors, and legacy title anchors are hooks on `platform.hooks`. The generator from Fern PR #64 is not copied, and the generic changelog renderer is not copied.

## Provenance

- Published snapshot: `GET https://voximplant.com/api/v2/getDoc?fqdn=references.fluttersdk`
- Pinned version: **Flutter SDK 3.17.0**
- SHA-256: `632eafbacb796b4f5431ab2cc91cd011a6c6a3ff7cfa99caef82d93330c5fbe4`
- File: `input.json`
- A later 3.18.0 source tree was not used. The public package repository is `https://github.com/voximplant/flutter_voximplant`.

The snapshot root is a `root` document. `normalize-flutter.mjs` passes its children to the engine, labels the four folders Call, Client, Hardware, and Messaging, and keeps their slugs (`call`, `client`, `hardware`, `messaging`). Root symbols stay beside those folders. `client/viclient` remains the `VIClient` route. Constructor FQDNs that both ended in `.ctor` become the title leaf, and the old FQDN stays an alias. Page self-fragments such as `#vicallreconnecting` stay aliases. Changelog headings are copied from the snapshot, including `3.6.0:`. The snapshot has versions and no dates, so none are added.

## Coverage

Measured after `npm run api-ref:sdk`:

- 534 source symbol occurrences, 534 unique source symbols
- 108 generated pages, 535 symbols, 0 overload groups
- 691 reference edges: 680 resolved, 11 external, 0 unresolved
- 1022 explicit anchors in the generated pages, 867 Markdown links in those pages

Sidebar symbol pages use the reviewed SVG kind icons. Overview, Changelog, and the four groups keep Font Awesome icons.

## Shared hook contract

Flutter-owned files are `scripts/sdk-reference/platforms/flutter/**`, the generated pages under `fern/docs/pages/api-reference/fluttersdk/**`, and `scripts/sdk-reference/voxdoc/reports/flutter.json`.

The integration owner merges the shared hook. Do not push this branch.

| Shared file | Hook |
| --- | --- |
| `platforms/registry.mjs` | append the Flutter platform |
| `platforms/contract.test.mjs` | accept `fluttersdk` beside `reactnative-v2` |
| `voxdoc/generate.mjs` | `config.aliases` and `config.provenanceNote` |
| `voxdoc/render.mjs` | Dart signatures, parameter tags, typedef parameters, changelog headings, and legacy anchors |
| `package.json` | run the two Flutter test files from `api-ref:sdk:test` |
| `check-style-guide.mjs` | skip generated `api-reference/fluttersdk/` prose |
| `fern/docs/assets/custom.css` | hide the Flutter edit link, same as React Native v2 |
| `presentation-guide.md` | Dart section |
| `fern/docs.yml` | generated Flutter navigation only |

`integrate.mjs` and `check-output.mjs` already follow `registry.mjs`. They do not need a Flutter-specific edit.
