/**
 * Shared contract for the next client SDK wave.
 *
 * Each SDK exports `platform` from `platforms/<id>/platform.mjs` via
 * `definePlatform`. The integration owner registers that module in
 * `registry.mjs`. SDK-specific snapshots, aliases, icons, and tests stay
 * in the platform directory. Android v3, Web v5, and iOS v3 are not
 * registered here: they keep `presentation: "published"` inside the
 * existing generators so their output stays put.
 *
 * Navigation order, current before legacy:
 * - Web v5, Android v3, iOS v3 stay published (websdk5, androidsdk3, iossdk)
 * - React Native v2 → reactnative-v2
 * - Flutter 3.17.0 → fluttersdk (current group)
 * Legacy, in this order:
 * - Web v4 → websdk4
 * - Android v2 → androidsdk (replaces the old placeholder; never before androidsdk3)
 * - iOS v2 → iossdk2
 * - React Native v1 → reactnative
 * Published v3/v5 routes stay androidsdk3, websdk5, and iossdk.
 * Web v5 generic redirects stay `/api-reference/websdk` and
 * `/api-reference/websdk/overview` → `/api-reference/websdk5/overview`.
 *
 * Report object consumed by integrate.mjs and check-output.mjs:
 * - schemaVersion: 1
 * - platform: string id
 * - navigation: Fern section (`section`, `slug`, `contents`)
 * - symbols: { id, url, aliases, title, kind }
 * - edges: { target, from, context, status, url, reason? }
 * - pages: Map of relative md x path → text (not serialized)
 * - stats, coverage, overloadGroups, provenance, sourceAliasCorrections
 * - redirects?: { source, destination }[]
 * - placement?: { beforeSlug, replaceSlugs }
 *   replaceSlugs may name only this platform's own route.
 *   beforeSlug inserts the section before another route and does not
 *   remove that route. On later runs the existing own slug is replaced
 *   in place.
 *
 * `presentation: "reviewed"` uses the shared `voxdoc/render.mjs` and requires
 * kind icons. It does not select a second renderer.
 * `presentation: "published"` is only the pinned Android v3 and Web v5
 * configs inside the existing generator. Do not register those routes here.
 *
 * `overviewLinks` is required. Use `[]` when the SDK has no quickstart.
 * Do not point a non-Web SDK at `/getting-started/platform/web`.
 */

const REQUIRED = [
  'id', 'title', 'reference', 'route', 'language', 'presentation',
  'repository', 'revision', 'sourcePath', 'snapshot', 'report', 'placement', 'overviewLinks',
];

export function definePlatform(config) {
  for (const key of REQUIRED) {
    if (config[key] == null || config[key] === '') throw new Error(`SDK platform missing ${key}`);
  }
  if (!['published', 'reviewed'].includes(config.presentation)) {
    throw new Error(`Unknown presentation ${config.presentation}`);
  }
  if (config.presentation === 'reviewed' && config.kindIcons !== true) {
    throw new Error(`${config.id} reviewed presentation requires kindIcons`);
  }
  if (!Array.isArray(config.overviewLinks)) throw new Error(`${config.id} overviewLinks must be an array`);
  if (!Array.isArray(config.placement.replaceSlugs) || !config.placement.replaceSlugs.length) {
    throw new Error(`${config.id} placement.replaceSlugs must list its own route`);
  }
  for (const slug of config.placement.replaceSlugs) {
    if (slug !== config.route) throw new Error(`${config.id} cannot replace another route: ${slug}`);
  }
  if (!config.placement.beforeSlug) throw new Error(`${config.id} placement.beforeSlug is required`);
  if (config.placement.beforeSlug === config.route) throw new Error(`${config.id} cannot insert before itself`);
  return config;
}
