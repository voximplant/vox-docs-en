# Payload importers

Convert partner machine-readable schemas (where available) into YAML-shaped
metadata for `providerPayloads` in `voxengine-reference.config.yml`.

## Run

From the `fern-docs` repository root:

```bash
npm run api-ref:voxengine:import-payloads -- --provider=grok-xai
npm run api-ref:voxengine:import-payloads -- --provider=grok-xai --apply
```

- Without `--apply`: writes `payload-importers/.cache/proposed-<provider>.yml` and prints a summary.
- With `--apply` (grok-xai only): merges new keys into `voxengine-reference.config.yml` immediately before the `methodPayloads:` block. Existing keys are never overwritten.

## Hybrid model

- **Automated:** `grok-xai` (xAI `voice-realtime.ws.json`). `openai-realtime` and `gemini-live` currently exit 0 with TODO stubs when no safe auto-mapping is available.
- **Manual:** Other connectors (Deepgram, ElevenLabs, Cartesia, etc.) use curated or stub entries in the YAML config; expand or refine those by hand.

## Cache

Downloaded schemas are cached under `payload-importers/.cache/` (dated filenames). That directory is gitignored.
