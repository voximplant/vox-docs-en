const SEGMENT_OVERRIDES = new Map([
  ['ElevenLabs', 'elevenlabs'],
  ['OpenAI', 'openai'],
  ['VoxEngine', 'voxengine'],
]);

/**
 * Convert a CamelCase or PascalCase symbol name into kebab-case for URL
 * segments, with explicit overrides for canonical product/API names.
 */
export function toKebab(name) {
  const raw = String(name || '');
  const override = SEGMENT_OVERRIDES.get(raw);
  if (override) return override;

  return raw
    .replace(/WebSocket/g, 'Websocket')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();
}

/**
 * Fragment id for a namespace/enum member. Must stay in sync with the
 * renderer so JSDoc `[ASRModelList.Deepgram.DEFAULT]` links resolve.
 */
export function toMemberAnchor(name) {
  const last = String(name || '').split('.').pop() || '';
  return last.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Standalone page for top-level `declare function` / `declare type`. */
export const SCENARIO_GLOBALS_SLUG = 'scenario-globals';
