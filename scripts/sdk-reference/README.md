# Client SDK references

This pipeline publishes native Fern pages for iOS SDK v3, Android SDK v3, and
Web SDK v5. Source documentation identifiers and links are resolved through
explicit symbol maps, with source targets retained in an edge audit.

```sh
npm run api-ref:sdk
npm run api-ref:sdk:check
npm run api-ref:sdk:test
```

Generation and checks use checked-in documentation snapshots and require no
private GitLab access. The separate `sdk-reference.yml` workflow runs the same
deterministic checks on Node 20. It does not fetch private SDK repositories,
deploy production, or establish an automatic SDK release trigger.

## Presentation

Layout rules for signatures, parameters, navigation, and the next SDK
integration live in [the presentation guide](presentation-guide.md). Each
platform keeps its own API grouping. New SDKs use the
[platform contract](platforms/contract.mjs) and the same renderer as the
published Web v5 reference. Android v3 and Web v5 stay on their pinned
configs. Web v5 omits the new-SDK hooks. Android v3 sets `kindIcons` and
renders a Kotlin constructor from the artifact class title.

## Next SDK wave

React Native SDK v2 is the first registered platform
(`platforms/reactnative-v2`). Its input is the raw public
`getDoc?fqdn=references.reactnative-v2` document for published tag `v2.0.0`.
The section sits with the current SDKs, before the Flutter placeholder, and
does not replace the React Native v1 page. The Android v2 placeholder is below
every current SDK. Flutter, Web v4, Android v2, and iOS v2 register the same
way when their branches are ready. The integration owner adds each finished
module to `platforms/registry.mjs`.

## Sources and refresh

- `docc/input/ios.json` contains normalized DocC render JSON for the published
  Core, Calls, and VideoEffects modules from iOS SDK 3.5.0. Every document retains
  its source URL, SHA-256, downloaded timestamp, and cohort. The repository context
  commit is recorded separately from the checksums of the published artifacts.
- `voxdoc/input/{android,web}.json` contain the SDK teams' documentation JSON.
  Exact commits, paths, and checksums are in the platform reports. See
  [the VoxDoc adapter notes](voxdoc/README.md) for source quirks and coverage.
- `changelogs/input/` contains published release notes for Android v3 and iOS
  v3. The generator builds native pages and audits links to API symbols. Web
  v5 continues to use the release notes in its VoxDoc snapshot.
- `guides/reports/guides.json` records the migrated quickstarts, migration
  guides, source corrections, and consumer-link rewrites. Existing examples
  for older SDK versions retain their original reference targets.

To refresh DocC from already-built documentation, run from the repository root:

```sh
node scripts/sdk-reference/docc/fetch-docc.mjs ../SDK/.sources/docc
node scripts/sdk-reference/docc/normalize-docc.mjs ../SDK/.sources/docc
npm run api-ref:sdk
```

`fetch-docc` uses curl on Windows/macOS/Linux. Its default mode refreshes every
requested artifact. `--reuse-cache` uses valid local copies and preserves their
original download times. Downloads are validated in temporary files before
replacing valid cache entries. The SDK team produces DocC archives with Xcode
on macOS.

Android/Web snapshot updates currently require authorized local SSH access to
the SDK repositories. Update the source revision/checksum metadata alongside
the snapshots, regenerate, and review the diff. Release-trigger integration
and its access mechanism still need agreement with the SDK team.

## iOS rendering and links

DocC Objective-C JSON Patch variants are applied before normalization so old
links can be matched to Swift symbols. Fern shows Swift only, with stable
section anchors and a native table of contents. Inherited SwiftUI symbols and
Objective-C-only symbols without Swift counterparts are recorded as exclusions.

`docc/reports/ios.json` includes all source IDs, aliases, generated routes,
cohorts, and used reference edges. The shared resolver records ambiguity and
missing targets as errors. Some Foundation/Swift symbols are explicitly
unresolvable in upstream DocC: their names remain visible, and the report
classifies those edges as external with
`reason: upstream-unresolvable-external-symbol`; this does not claim a working
external URL. Original declaration type links, including recognized precise
identifiers, appear directly in signatures and parameter rows.

`integrate.mjs` updates the SDK navigation sections, changelogs, guide entries,
and compatibility redirects. It preserves unrelated navigation. `check-output`
checks every SDK symbol and resolved edge against published navigation and
explicit anchors, and confirms that resolved links were emitted in the source
page. The tests cover source identity/variant coverage, overloads, exact alias
collisions, required protocol metadata, and compilation of generated MDX.

## Review gates

Local checks establish deterministic generation, source/link coverage, and
valid MDX. A deployed PR preview must still verify per-page Markdown,
`llms.txt`, and fragment navigation. Check search on a deployment with an index.
Ask Fern retrieval requires a live answer/citation test; its current system
prompt is oriented toward VoxEngine and JavaScript and has not been changed
in this SDK change. Any prompt expansion belongs in a separate PR.

The migration does not change old-site redirects. Redirecting existing
`voximplant.com/docs/...` URLs requires a separate old-site rollout. Only the
existing new-site Web overview aliases are redirected here.
