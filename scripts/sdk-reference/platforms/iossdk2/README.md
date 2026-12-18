# iOS SDK v2 reference

The shared VoxDoc renderer publishes this SDK at `/api-reference/iossdk2`. DocC iOS SDK v3 stays at `/api-reference/iossdk` and is not regenerated here.

## Provenance

- Retrieval: `GET https://voximplant.com/api/v2/getDoc?fqdn=references.iossdk`
- Pinned version: **2.60.0** (changelog heading `2.60.0`)
- SHA-256: `b77eaaf6609f3ba3de9f17335486858af928372677ce10202ca988cd289fd642`
- File: `input.json`
- The published artifact has no git revision. The platform `revision` is this SHA-256.
- Swift and Objective-C signatures: `scripts/sdk-reference/voxdoc/swift-highlight.mjs`
- `protocol` is an iOS v2 `extraKinds` value. Its icon is the existing interface SVG via `symbolIcons`. It is not added to the global kind or icon tables.

## Coverage

Measured after `npm run api-ref:sdk`:

- 628 source symbol occurrences, 628 unique source symbols
- 91 generated pages, 629 symbols, 0 overload groups
- 940 reference edges: 897 resolved, 43 external, 0 unresolved

## Placement

Legacy group, after Android SDK v2 and before React Native v1: `websdk4`, `androidsdk`, `iossdk2`, `reactnative`.
