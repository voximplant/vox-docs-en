# VoxEngine API Reference Pipeline TODO

This backlog is intentionally local to the generator folder so maintainers can
see what remains after the first consolidated-page implementation.

## Near Term

- Add a CI job that runs `npm run api-ref:voxengine` and fails when the
generator produces an uncommitted diff.
- Wire this generator into the existing `Update VoxEngine Typings` workflow so
updates to `typings/voxengine.d.ts` regenerate the API Reference pages in the
same commit.
- Add a small fixture-based unit test for `reference-model.mjs` covering:
consolidated page resolution, consumed symbol hiding, and provider payload
lookup.
- Add a small fixture-based unit test for `mdx-renderer.mjs` covering:
provider payload enrichment, JSX attribute escaping, and inherited event
payload fields.

## Next Consolidated Pages

- Extend the `Grok` pattern to other Voice AI connector namespaces:
`OpenAI`, `Gemini`, `Deepgram`, `Ultravox`, `ElevenLabs`, and `Cartesia`.
- Consider consolidating playback and media pages:
`Player`, `SequencePlayer`, `Recorder`, `StreamingAgent`, `WebSocket`.
- Consider consolidating telephony lifecycle pages:
`Conference`, `Endpoint`, `PhoneNumber`, `CallList`, `SmartQueue`.

## Provider Payload Metadata

- Add provider payload metadata for the most common generic `data: Object`
events in:
`OpenAI.RealtimeAPIEvents`, `OpenAI.Beta.RealtimeAPIEvents`,
`Gemini.LiveAPIEvents`, `Deepgram.VoiceAgentEvents`,
`Ultravox.WebSocketAPIEvents`,
`ElevenLabs.AgentsEvents`, and `Cartesia.AgentsEvents`.
- For each provider payload entry, prefer an official partner docs URL and a
minimal verified field list over a guessed schema.

## Documentation Quality

- Review all curated `relatedGuides` links after each navigation restructure.
- Keep intro copy short; use snippets only if the config starts carrying long
reusable prose.
- Avoid hiding standalone pages from generated output until there is a clear
decision that the consolidated page fully replaces them in navigation.

## Known Local Validation Notes

- On Windows, prefer:
  ```bash
  node node_modules/fern-api/cli.cjs check --warnings
  ```
  over `npm run check` if `scripts/fern-cli.sh` has CRLF line endings.
- Full `npm run lint` currently includes example files outside this generator
and may fail on pre-existing issues. Use:
  ```bash
  npx eslint "scripts/voxengine/api-reference/**/*.mjs"
  ```
  for generator-only lint validation.

