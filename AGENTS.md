# Author documentation checks

Use incoming/outgoing for call direction, STT or speech-to-text, and TTS or text-to-speech. Preserve actual API symbols and code identifiers. Use uppercase environment variable names for secrets, never put secret values in documentation. Verify crosslinks and fragments locally.

Run `npm ci` and `npm run check:author`. The checks enumerate Overview, Voice AI, Platform, SDK and Help navigation and require routed pages to be MDX. The fragment check validates author redirects, their destination fragments, duplicate IDs and links between author routes. It excludes API Reference targets.

The Fern check uses a temporary projection containing only author pages. Its `broken-links` rule is set to error. Diagnostics explicitly reporting a broken link to `/reference/` are omitted because that tab is outside the projection; the links remain unchanged. Other Fern errors fail the check. With `FERN_TOKEN`, it runs `fern check --warnings`; without a token (including fork pull requests), it uses `fern check --local --warnings`. Missing-redirect warnings explicitly naming excluded Reference URLs are filtered; unknown warnings remain visible. Authenticated checks have not been verified against a live token. This job does not deploy a preview.
