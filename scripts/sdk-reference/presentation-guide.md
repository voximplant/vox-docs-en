# Client SDK reference presentation

Use this guide when adding or updating a client SDK reference. The [pipeline
README](README.md) explains how to pin inputs, generate pages, and run checks.

## What stays consistent

Each SDK keeps its own API hierarchy. Common kinds of content use the same
presentation. Use DocC roles and topics for iOS, or VoxDoc kinds and ownership
for Android and Web. Do not copy iOS's sidebar taxonomy into Web or Android.
[SDK team decision](https://voximplant.slack.com/archives/C0CGN4PRK7X/p1794921079169529).

- **Pages:** Put the SDK symbol name in the page title. Show its kind in a
  group or declaration, not as `(class)` or `(object)` beside the name. Start
  with the source summary, then the main declaration. Do not put a standalone
  parent-module link before the summary; the sidebar provides that context.
  Keep module overview routes and descriptions. Avoid duplicating the sidebar
  when it already lists the same destinations; keep useful cross-page topics.
- **Navigation:** Preserve the source ownership tree. Shorten module display
  labels without renaming package identifiers or route slugs. If a parent type
  has published child pages, let the sidebar expand to show them and keep the
  parent itself clickable. Do not infer ownership by splitting a display name.
- **Sidebar icons:** Give every SDK tree entry an icon for its kind: L2
  modules, nested folders, nested Overview pages, and every symbol page. Leave
  the SDK root in API Reference without an icon, as with `iOS SDK v3`,
  `Android SDK v3`, and `Web SDK v5`. L2 modules and nested folders (`Errors`,
  `Events`, `Logger`, `Watchable`, and the fallback folder) use thematic
  `fa-duotone` icons. Nested Overview pages use `fa-duotone fa-book-open`.
  Keep the section's existing top Overview and Changelog icons. Symbol pages
  (`class`, `interface`, `enum`, `typedef`, `function`, `error`, `const`) use
  a 20×20 SVG at `fern/docs/assets/sdk-icons/<kind>.svg`. Draw the glyph with
  a geometric `<path>`, not `<text>`, so it does not depend on an OS font.
  Match the weight of neighboring `fa-duotone` icons. Use Tinted Duotone, not
  a solid bright fill: a translucent plate (`fill-opacity="0.14"`), a thin
  frame (`stroke-opacity="0.30"`, `stroke-width="1"`, `rx="4"`), and a letter
  in that kind's hue. Color it with `var(--sdk-nav-icon-<kind>, <fallback>)`
  in `fern/docs/assets/custom.css`. Do not put a theme `class` on the root
  `<svg>`; Fern replaces it with `fern-file-icon`. Light (`:root`) fallbacks
  are deep and muted; dark (`html.dark`) fallbacks are soft pastels:
  `interface` `#7c3aed` / `#c4b5fd`, `class` `#0369a1` / `#7dd3fc`,
  `function` `#047857` / `#6ee7b7`, `enum` `#b45309` / `#fcd34d`,
  `typedef` `#4338ca` / `#a5b4fc`, `error` `#b91c1c` / `#fca5a5`,
  `const` `#0f766e` / `#5eead4`.
- **On this page:** Use native Fern headings for member groups and members.
  Use `### Name [#published-id]` when a heading replaces an existing explicit
  anchor. Do not also emit an element with that same ID. Keep the explicit
  permalink beside generated Android and Web member headings: the Astro
  renderer displays native headings but does not copy their links on click.
  The permalink uses the same ID and remains a regular fragment link when
  copying is unavailable. Enable and check the native mobile disclosure as
  well as the desktop rail. Do not add a duplicate member index in the
  article. Keep legacy alias anchors where their IDs differ.
- **Signatures:** Keep code in its SDK language, in a single visual block with
  distinct keyword, annotation, and linked type styles. Use the shared
  `sdk-reference-typed` and `sdk-reference-field-row` styles for new
  adapters; Swift-specific classes are aliases for existing DocC pages.
  Link types in declarations and parameter rows when the source has a
  resolvable target. Use one language tokenizer and the shared
  `sdk-reference-token-*` palette in three places: the type declaration, the
  member signature, and the parameter type inside `.sdk-reference-field-type`.
  Do not leave parameter types as flat gray text; that gray is hard to read
  in the light theme. Show in the declaration that an error type is an error,
  for example `class Name extends Error` in TypeScript or JavaScript, or that
  language's equivalent. Render page-level constants and functions with their
  keywords, such as `const` and `function`.
  Use parameter boundaries for long declarations and let the code block scroll
  if a single expression is too wide. Avoid breaking `?`, a generic, a callback,
  or a default expression into separate code chips. Omit the decorative method
  icon. A constructor group can go straight to its signatures; give overloads
  distinct labels and anchors when needed for navigation.
- **Parameters:** Use vertically separated rows. Emphasize the name, give the
  type a distinct tone, and place the description below. Do not use a wide
  parameter table or write “no parameters.” Preserve nesting and existing
  parameter anchors. Do not invent a description or mark an unknown requirement
  as known to fill a row. Separate the description from the header with the
  secondary color `.sdk-reference-field-description` and a gap above it. Do
  not fade the whole block with `opacity`; links and inline code in the
  description stay at full contrast. Reset extra margins on nested `<p>`
  elements inside `.sdk-reference-field-main` and
  `.sdk-reference-field-description`. Do not print `Required` in a language
  where parameters are required by default, such as TypeScript. Show only the
  exception (`Optional`), and keep it aligned with that language: `?` means
  optional in TypeScript and nullable in Kotlin.
- **Enum values:** Show each value once, with its description and stable anchor,
  in compact separated rows. Keep the order supplied by the SDK artifact. A
  different declaration order, such as Android `Node`, requires an upstream
  SDK artifact change. Do not sort by display name or numeric value in Fern.
- **API metadata:** Keep deprecation, availability, exceptions, and meaningful
  notes. Omit a separate read-only label if `val`, `{ get }`, or `readonly`
  already carries that information. Preserve restrictions that a short
  declaration cannot express. Compact inherited entries only when the source
  proves they are standard implementations; keep documented SDK overrides.
  Place `Since <version>`, `Optional`, and `Deprecated` in right-side pills
  (`.sdk-reference-tags`). On members, put the pills in
  `.sdk-reference-member-actions` beside the permalink and strictly outside
  `### Name [#anchor]`, so badge text never enters On this page. When source
  metadata marks a member static and the displayed signature does not contain
  the `static` keyword, add a `Static` pill in that same member-actions group
  and do not also print `**Static.**`. Objective-C `+` is not that keyword. If
  the signature already shows `static`, omit both the pill and `**Static.**`.
  Do not add either without the metadata. A page with no member title keeps
  `**Static.**` unless its existing `.sdk-reference-page-tags` group can hold
  the pill. On parameters
  and payload fields, put them on the right of `.sdk-reference-field-header`
  with `flex-wrap`. On the page, use `.sdk-reference-page-tags`, and put a
  deprecation reason in a separate `<Warning>`, not inside the pill. Leave
  multiline blocks such as `Throws` and `See also` as ordinary sections.
  Separate adjacent badge `<span>` elements with a space so Markdown and RAG
  exports do not glue them into `Since 5.1.0Optional`.
- **Published HTML:** Fern removes a normal space between adjacent `<span>`
  elements. Separate syntax tokens with `&#160;`. `remark-smartypants` curls
  an ASCII `"` into `“”` even inside `<span>` or `<code>`. Emit a signature
  string literal as an MDX expression, `{"\"...\""}`, so the published quote
  stays U+0022. Markdown inline code keeps the same ASCII quotes: wrap a raw
  `MD5(oneTimeKey+"|"+MD5(user+":voximplant.com:"+password))` formula that
  way, with its quotes inside the span. Wrap only the exact example
  `"username@appname.accname.voximplant.com"`, and leave those quotes outside
  the delimiters. Do not rewrite fenced code, inline code that is already
  correct, or any other quotation. When a type contains a Markdown link,
  stop reading the link at `]` unless `(` follows. Otherwise `Type[]` or a
  tuple `[A, B]` glues onto the next link.

## Apply the rules in the platform's language

- **Swift / DocC:** The [iOS review in PR #92](https://github.com/voximplant/fern-docs/pull/92)
  is the reference design. Render Swift only. Use Objective-C variants to map
  legacy links, not to expose a second language tab. Preserve `case`, associated
  values, and the old case anchors. Keep protocol requirement metadata without a
  redundant prose line. A Swift signature that already includes `static` does
  not repeat it; an Objective-C `+` method uses the `Static` pill. Compact
  default implementations only where DocC marks them synthesized and inherited
  from Swift. Record exclusions explicitly.
- **Kotlin / Android VoxDoc:** Where the artifact identifies the kind, show
  `object VICore`, `class`, `interface`, or `enum class` as appropriate without
  guessing modifiers. Put source annotations in the signature; do not infer an
  annotation or its arguments from a static flag. Normalize Kotlin syntax when
  the annotation name and payload are known; indicate omitted arguments when
  the exporter does not provide them. A `?` after the type allows `null`; it
  does not let the caller omit the argument. In the current Android export, the
  direct typed parameters with no `optional` flag are required and those with
  `optional: true` are optional. Keep this rule specific to this source format.
  Render those existing labels as `.sdk-reference-tags` pills. Do not add
  `Required` to TypeScript. A constructor signature is the artifact title,
  which is the owner class, plus the artifact's typed parameters:
  `CallSettings()` or `Image(bitmap: Bitmap)`. Do not replace that title with
  the word `constructor`, and do not invent a parameter or a default.
  Overload groups keep the `Constructors` and `Overload N` headings and their
  existing anchors.
  Group Android properties marked as companion members separately from
  instance properties. Keep linked types and existing IDs in both groups.
- **Defaults:** Prefer explicit values from the artifact. A safe exact Kotlin
  value can appear in the signature, including `false` or `0`. Preserve prose
  when it contains a condition, meaning beyond the literal, or an expression
  the source does not identify. For example, `CameraDevice.autoFocus` defaults
  to true **if supported**, so keep the condition in prose. `flash` can show
  `= false`. Never derive a default from nullability.
- **TypeScript / Web VoxDoc:** Use `?` on the name for explicitly optional
  parameters, properties, and callbacks. Keep published function types when
  reconstructing them from fields would change an overload, generic, or
  callback. Preserve defaults in prose when an initializer would make an
  interface or ambient signature invalid. Do not infer requiredness, Kotlin
  annotations, or companion members from unrelated Web metadata. Never print
  `Required`. Show `Optional` only when the source sets `optional: true`, and
  keep the `?` in the signature. Render `error_class` as
  `class Name extends Error`. Render a page-level `const` as
  `const name: Type`. Highlight declarations, member signatures, and parameter
  types with `scripts/sdk-reference/voxdoc/ts-highlight.mjs`. Preserve Markdown
  links, `<br />`, and `&#160;`, and never emit a raw `<` or `{` from
  TypeScript syntax. In the Web sidebar, keep the current L2 module icons and
  the top Overview / Changelog icons.
- **Dart / Flutter VoxDoc:** Render Dart through `platform.hooks` on the shared
  renderer (`scripts/sdk-reference/voxdoc/render.mjs`). A typedef is
  `typedef Name = Return Function(...);`, including `void` when the artifact
  says so. Put the return type before the function or method name. `?` after a
  type means the value may be null; it does not make the argument optional.
  Positional parameters are required unless the artifact marks them optional,
  in which case they are wrapped in `[]`. Named parameters stay in `{}` in
  source order. Write the `required` keyword only for a named parameter that
  the artifact does not mark optional. Do not print `Required`. Show `Optional`
  only when the caller may omit the argument. Enum values keep the case name as
  the signature, so an existing static flag becomes the `Static` pill. A class
  constant that already renders `static const` does not repeat it. Keep an
  artifact `defaultValue` in the signature, including `false`, `0`, and
  `const {}`. Do not invent a
  default from nullability or from a later SDK source. Display the published
  groups as Call, Client, Hardware, and Messaging, and keep root symbols at
  the SDK root. Symbol pages use the reviewed SVG kind icons. Route slugs stay
  the published `fluttersdk` paths, including `client/viclient`. Pin the
  reference to the published Flutter SDK 3.17.0 snapshot and do not label it
  as a later source revision. Changelog headings stay exactly as published;
  do not add dates.

Review sources: [Web SDK review](https://voximplant.slack.com/archives/C0CGN4PRK7X/p1796885441755909),
[Android review](https://voximplant.slack.com/archives/C0CGN4PRK7X/p1796732729140659),
[member navigation](https://voximplant.slack.com/archives/C0CGN4PRK7X/p1796732773239739),
[parameter rows](https://voximplant.slack.com/archives/C0CGN4PRK7X/p1796734363809379),
[annotations](https://voximplant.slack.com/archives/C0CGN4PRK7X/p1796735635209039),
[defaults](https://voximplant.slack.com/archives/C0CGN4PRK7X/p1796736299763039),
[copy links](https://voximplant.slack.com/archives/C0CGN4PRK7X/p1796735218275889),
[enum order](https://voximplant.slack.com/archives/C0CGN4PRK7X/p1796735361117739),
[nested types](https://voximplant.slack.com/archives/C0CGN4PRK7X/p1796737397055919),
and [module labels](https://voximplant.slack.com/archives/C0CGN4PRK7X/p1796737530893269).

## Before handing off a new SDK

1. Pin the source, revision, path, and checksum. Add the renderer and
   navigation adapter, then regenerate; do not edit the generated MDX. Keep
   the source-to-output symbol map, aliases, and exclusions. Fail on
   unresolved or ambiguous SDK links; do not invent targets.
2. Compare published routes, aliases, and anchors against the previous build.
   Include a property and enum value, an overloaded constructor, a nested type
   with its own page, and a parameter link. An old fragment must still land on
   the correct content and occur once in the rendered page.
3. Run `npm run api-ref:sdk`, `npm run api-ref:sdk:check`,
   `npm run api-ref:sdk:test`, `npm run docs:fragments`, and the repository's
   style and Fern checks. Add targeted tests for source shapes not already
   covered. The existing SDK workflow runs deterministic generation checks
   without private SDK repository access.
4. On a Fern preview, use both light and dark themes at desktop and phone
   widths. Open the mobile disclosure with the keyboard and follow a member
   link. Open the same fragment directly in a fresh navigation and use its
   copy control. The sticky header and disclosure must cover neither.
   Check a long signature, linked nullable and generic types, readable
   parameter rows, and expandable nested sidebar items. Include one page
   with no parameters. The On this page list must not contain badge text.
   Signature quotes stay straight ASCII, and a space remains between tokens.
   In both themes, sidebar icons match the weight of neighboring
   `fa-duotone` icons and do not form solid color blocks.
5. Open each sample as `.md`, and check the relevant section's `llms.txt`;
   a root index can link to a section index instead of every symbol page.
   Confirm the same declarations, parameter information, and type links
   survive outside the rendered UI. Badge text in `.md` stays separated, as
   in `Since 5.1.0 Optional`, not `Since 5.1.0Optional`. Test search on an
   indexed deployment.
   For Ask Fern, verify an answer cites the right SDK page; a page or Markdown
   file being present does not establish retrieval quality.

## Presentation gate

Web v5, Android v3, and iOS v3 already use the shared renderer, CSS, and this
guide from main. New SDKs use that same `voxdoc/render.mjs`. Do not add a
second renderer. `presentation: "reviewed"` in
[`platforms/contract.mjs`](platforms/contract.mjs) means the platform opts into
kind icons and the shared formatter. It does not select another file.
`presentation: "published"` stays on the pinned Android v3 and Web v5 configs,
which are not registered here. Web v5 omits `overviewLinks`, `kindIcons`, and
`placement`. Android v3 omits `overviewLinks` and `placement`, and sets
`kindIcons` so symbol pages use the shared SVG map. Generation must match the
committed pages and reports. Do not hand-edit those outputs.

Register the next SDK in `platforms/registry.mjs`. Keep its snapshot, tests,
and icon map in `platforms/<id>/`. `source-aliases.json` is strict: every
generated platform needs its own array, and an empty array means no
corrections. Do not invent an alias. Set `overviewLinks` explicitly. An empty
list publishes no quickstart and must not borrow the Web quickstart.
`placement.replaceSlugs` may name only that SDK's own route.
`placement.beforeSlug` inserts the section before another route and leaves
that route in place.

Current client SDK sections stay above every legacy section, in this order:
Web v5 `websdk5`, Android v3 `androidsdk3`, iOS v3 `iossdk`, React Native v2
`reactnative-v2`, Flutter `fluttersdk`. Legacy follows: Android v2
`androidsdk`, then Web v4 `websdk4` and iOS v2 `iossdk2` when they arrive,
then React Native v1 `reactnative`. React Native v1 replaces its placeholder
and stays in that legacy slot. The Android v2 placeholder stays below the
current group even though its route is `androidsdk`.

When the artifact sets `attributes.platform` with an `ios` or `android` key,
show that platform name as a tag. Keep the source hierarchy, and give the SDK
its own changelog instead of the shared Android/iOS changelog page.
