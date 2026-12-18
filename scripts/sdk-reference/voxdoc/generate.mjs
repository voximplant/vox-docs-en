import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createResolver } from '../lib/links.mjs';
import { markdownLinks, parameterAnchor, plainDeclaration, renderOverview, renderPage, segment } from './render.mjs';
import { applyKindIcons } from './icons.mjs';
import { refineVoxdocNavigation } from './navigation.mjs';
import { registeredPlatforms } from '../platforms/registry.mjs';

export { safeMdx } from './render.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const CONTAINERS = new Set(['ref_folder', 'module']);
const MEMBER_KINDS = new Set(['prop', 'method', 'constructor', 'constants', 'const']);
const CALLABLES = new Set(['constructor', 'method', 'function']);
const KINDS = new Set([...CONTAINERS, ...MEMBER_KINDS, 'class', 'interface', 'enum', 'object', 'typedef', 'error_class', 'function', 'changelog']);
export const PLATFORMS = {
  android: {
    title: 'Android SDK v3', reference: 'androidsdk3', route: 'androidsdk3', language: 'kotlin',
    // Shared applyKindIcons pass. Source kinds only: object uses the existing class SVG.
    // overviewLinks and placement stay omitted. Web v5 does not set this flag.
    kindIcons: true,
    repository: 'https://git.zingaya.com/android/android_sdk_v3',
    revision: '9dff724e4c562cc2e3bb9731ad0f6184a558498a', sourcePath: 'sdks/doc/reference.json',
  },
  web: {
    title: 'Web SDK v5', reference: 'websdk-v5', route: 'websdk5', language: 'typescript',
    repository: 'https://git.zingaya.com/voximplant-core/websdk',
    revision: JSON.parse(fs.readFileSync(path.join(HERE, 'input/web-source.json'), 'utf8')).revision,
    sourcePath: 'packages/websdk/doc/websdk5.ad.json',
  },
};
const L2_ICONS = {
  androidsdk3: {
    Overview: 'fa-duotone fa-list-check',
    'com.voximplant.android.sdk.calls': 'fa-duotone fa-phone',
    'com.voximplant.android.sdk.core': 'fa-duotone fa-cube',
    'com.voximplant.android.sdk.logging': 'fa-duotone fa-file-lines',
    'com.voximplant.android.sdk.renderer.compose': 'fa-duotone fa-display',
    'com.voximplant.android.sdk.video.effects': 'fa-duotone fa-wand-magic-sparkles',
    'com.voximplant.android.sdk.video.processor': 'fa-duotone fa-video',
    Changelog: 'fa-duotone fa-list-timeline',
  },
  websdk5: {
    Overview: 'fa-duotone fa-list-check',
    Call: 'fa-duotone fa-phone',
    Conference: 'fa-duotone fa-people-group',
    Core: 'fa-duotone fa-cube',
    NoiseSuppressionAggressive: 'fa-duotone fa-waveform',
    NoiseSuppressionBalanced: 'fa-duotone fa-waveform-lines',
    PushService: 'fa-duotone fa-bell',
    SmartQueue: 'fa-duotone fa-list-ol',
    Statistics: 'fa-duotone fa-chart-line',
    Stream: 'fa-duotone fa-tower-broadcast',
    VideoProcessor: 'fa-duotone fa-video',
    VideoProcessorAdvancedModel: 'fa-duotone fa-wand-magic-sparkles',
    Changelog: 'fa-duotone fa-list-timeline',
  },
};
export const WEB_SYMBOL_ICONS = {
  class: './docs/assets/sdk-icons/class.svg',
  interface: './docs/assets/sdk-icons/interface.svg',
  enum: './docs/assets/sdk-icons/enum.svg',
  typedef: './docs/assets/sdk-icons/typedef.svg',
  function: './docs/assets/sdk-icons/function.svg',
  method: './docs/assets/sdk-icons/function.svg',
  error_class: './docs/assets/sdk-icons/error.svg',
  const: './docs/assets/sdk-icons/const.svg',
  constants: './docs/assets/sdk-icons/const.svg',
  prop: './docs/assets/sdk-icons/const.svg',
  object: './docs/assets/sdk-icons/class.svg',
};

/** Thematic icon for a nested Web SDK folder. L2 modules keep their own icons. */
export function webFolderIcon(title) {
  const name = String(title ?? '');
  if (name === 'Errors' || name.endsWith('Errors')) return 'fa-duotone fa-circle-exclamation';
  if (name === 'Events' || name.endsWith('Events')) return 'fa-duotone fa-bolt';
  if (name === 'Logger') return 'fa-duotone fa-file-lines';
  if (name === 'Watchable') return 'fa-duotone fa-eye';
  return 'fa-duotone fa-folder';
}

export function applyWebSdkIcons(navigation, model) {
  if (model?.config?.route !== 'websdk5') return navigation;
  const kindByPath = new Map();
  for (const record of model.records || []) {
    if (!record.isPage) continue;
    kindByPath.set(`docs/pages/api-reference/${model.config.route}/${record.file}`, record.raw.kind);
  }
  function visit(node, nested) {
    if (node.section) {
      if (!node.icon) node.icon = webFolderIcon(node.section);
      // Reinsert contents so `icon` is serialized before the nested list.
      if (Array.isArray(node.contents)) {
        const contents = node.contents.map(child => visit(child, true));
        delete node.contents;
        node.contents = contents;
      }
      return node;
    }
    if (!node.page) return node;
    if (nested && node.page === 'Overview' && node.slug === 'overview') {
      node.icon = 'fa-duotone fa-book-open';
      return node;
    }
    if (node.icon) return node;
    const kind = kindByPath.get(node.path);
    const icon = WEB_SYMBOL_ICONS[kind];
    if (!icon) throw new Error(`Missing Web SDK sidebar icon for ${node.page} (${node.path}, kind ${kind || 'unknown'})`);
    node.icon = icon;
    return node;
  }
  for (const node of navigation.contents || []) visit(node, false);
  return navigation;
}

export function platformsById() {
  return { ...PLATFORMS, ...Object.fromEntries(registeredPlatforms.map(item => [item.id, item])) };
}

function withL2Icon(node, routeOrConfig) {
  const route = typeof routeOrConfig === 'string' ? routeOrConfig : routeOrConfig.route;
  const icons = typeof routeOrConfig === 'string' ? L2_ICONS[route] : (routeOrConfig.l2Icons || L2_ICONS[route]);
  const icon = icons?.[node.page || node.section];
  if (!icon) return node;
  if (node.page) {
    const page = { page: node.page, path: node.path };
    if (node.slug) page.slug = node.slug;
    page.icon = icon;
    return page;
  }
  return { section: node.section, slug: node.slug, icon, contents: node.contents };
}
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const last = value => value.split('.').at(-1);

export function rewriteMarkdownLinks(text, resolve, context = '') {
  let result = '';
  let cursor = 0;
  for (const link of markdownLinks(text)) {
    result += text.slice(cursor, link.start) + resolve(link.target, context) + link.title;
    cursor = link.end;
  }
  return result + text.slice(cursor);
}

function overloadSignature(node) {
  if (!CALLABLES.has(node.kind)) return '';
  return JSON.stringify({ params: (node.params || []).map(p => ({ title: p.title, types: p.types, optional: p.optional })), types: node.types, returns: node.returns });
}

/** Merge namespace fragments, retaining real overloads and same-FQDN different kinds. */
export function buildModel(tree, config) {
  if (!Array.isArray(tree)) throw new Error('VoxDoc input must be an array');
  const kinds = new Set([...KINDS, ...(config.extraKinds || [])]);
  const parameterKinds = new Set([...(config.parameterKinds || []), ...(config.parameterSymbolKinds || [])]);
  const prefix = `references.${config.reference}.`;
  const records = new Map();
  const roots = [];
  const sourceOccurrences = [];
  function ingest(raw, parent) {
    if (!kinds.has(raw.kind)) throw new Error(`Unknown VoxDoc kind ${raw.kind} at ${raw.fqdn}`);
    if (!raw.fqdn?.startsWith(prefix)) throw new Error(`Unexpected source FQDN ${raw.fqdn}`);
    const signature = overloadSignature(raw);
    const key = `${raw.fqdn}|${raw.kind}|${signature}`;
    sourceOccurrences.push({ id: raw.fqdn, kind: raw.kind });
    let record = records.get(key);
    if (!record) {
      record = { key, original: raw, raw, parent, children: [], signature, relative: raw.fqdn.slice(prefix.length).replaceAll('.', '/') };
      records.set(key, record);
      if (parent) parent.children.push(record);
      else roots.push(record);
    } else if ((record.original.description || '') !== (raw.description || '')) {
      throw new Error(`Conflicting descriptions for ${raw.fqdn}`);
    }
    for (const child of raw.children || []) ingest(child, record);
    return record;
  }
  for (const root of tree) ingest(root, null);
  const all = [...records.values()];
  const byFqdn = new Map();
  for (const record of all) {
    if (!byFqdn.has(record.raw.fqdn)) byFqdn.set(record.raw.fqdn, []);
    byFqdn.get(record.raw.fqdn).push(record);
  }
  const base = `/api-reference/${config.route}`;
  function allocate(record) {
    const node = record.raw;
    record.isPage = !record.parent || !MEMBER_KINDS.has(node.kind) || CONTAINERS.has(record.parent.raw.kind);
    if (record.isPage) {
      record.page = record;
      record.file = `${record.relative}${CONTAINERS.has(node.kind) ? '/overview' : ''}.mdx`;
      record.url = `${base}/${record.relative}${CONTAINERS.has(node.kind) ? '/overview' : ''}`;
    } else {
      allocateIfNeeded(record.parent);
      record.page = record.parent.page;
      const same = byFqdn.get(node.fqdn).filter(x => x.raw.kind === node.kind);
      record.anchor = segment(last(node.fqdn)) + (same.length > 1 ? `-${hash(record.signature).slice(0, 10)}` : '');
      record.url = `${record.page.url}#${record.anchor}`;
    }
    const siblings = byFqdn.get(node.fqdn);
    record.id = siblings.length === 1 ? node.fqdn : `${node.fqdn}::${node.kind}${siblings.filter(x => x.raw.kind === node.kind).length > 1 ? `::${hash(record.signature).slice(0, 10)}` : ''}`;
  }
  function allocateIfNeeded(record) { if (!record.url) allocate(record); }
  for (const record of all) allocateIfNeeded(record);
  const symbols = [{ id: `references.${config.reference}`, url: `${base}/overview`, aliases: [`/docs/references/${config.reference}`], title: config.title, kind: 'sdk_root' }];
  const overloadGroups = [];
  const legacy = relative => `/docs/references/${config.reference}/${relative}`;
  for (const record of all) {
    const node = record.raw;
    const siblings = byFqdn.get(node.fqdn).filter(x => x.raw.kind === node.kind);
    const aliases = [];
    if (record.isPage) {
      aliases.push(legacy(record.relative));
      if (record.parent && MEMBER_KINDS.has(node.kind)) aliases.push(`${legacy(record.parent.relative)}#${last(node.fqdn)}`);
      // A published folder links some child pages as fragments (`Voximplant#getinstance`).
      // Opt-in so Android and Web alias sets stay unchanged.
      if (config.containerFragmentAliases && record.parent && CONTAINERS.has(record.parent.raw.kind)) {
        aliases.push(`${legacy(record.parent.relative)}#${last(node.fqdn)}`);
        aliases.push(`${legacy(record.parent.relative)}#${segment(node.title)}`);
      }
    }
    else if (siblings.length === 1) {
      aliases.push(`${legacy(record.page.relative)}#${last(node.fqdn)}`);
      // Overload titles repeat the base name (`setCamera` on `#setcamera_2`).
      // Keep the title alias only when it is the member anchor, so `_2`/`_3`/`_4` stay exact.
      const titleAnchor = segment(node.title);
      if (!config.titleAliasMatchesAnchor || titleAnchor === segment(last(node.fqdn))) {
        aliases.push(`${legacy(record.page.relative)}#${titleAnchor}`);
      }
      for (const name of node.aliasTitles || []) {
        aliases.push(`${legacy(record.page.relative)}#${String(name).toLowerCase().replace(/[^a-z0-9]+/g, '')}`);
        aliases.push(`${legacy(record.page.relative)}#${segment(name)}`);
      }
      // A property and a nested type can share their case-folded FQDN.
      // The slash URL addresses the type; the property uses #member.
      if (!all.some(other => other.isPage && other.relative === record.relative)) aliases.push(legacy(record.relative));
    }
    if (siblings.length === 1) aliases.push(node.fqdn);
    symbols.push({ id: record.id, url: record.url, aliases: [...new Set(aliases)], title: node.title, kind: node.kind });
  }
  for (const [fqdn, entries] of byFqdn) {
    if (entries.length < 2 || !entries.every(x => x.raw.kind === entries[0].raw.kind && !x.isPage)) continue;
    const page = entries[0].page;
    const anchor = segment(last(fqdn));
    const group = { id: `${fqdn}::overloads`, fqdn, page, anchor, url: `${page.url}#${anchor}`, entries };
    overloadGroups.push(group);
    symbols.push({ id: group.id, url: group.url, aliases: [fqdn, `${legacy(page.relative)}#${last(fqdn)}`, legacy(entries[0].relative)], kind: 'overload_group', title: entries[0].raw.title });
  }
  for (const owner of all) {
    function parameters(params, parents = []) {
      for (const parameter of params || []) {
        const names = [...parents, parameter.title];
        // Default parameters have no kind. Event payloads are `kind: prop` and stay anchors when a platform lists that kind.
        if (parameter.fqdn && (!parameter.kind || parameterKinds.has(parameter.kind))) symbols.push({ id: parameter.fqdn, url: `${owner.page.url}#${parameterAnchor(owner, names)}`, aliases: [legacy(parameter.fqdn.slice(prefix.length).replaceAll('.', '/'))], title: parameter.title, kind: 'parameter' });
        if (parameter.params) parameters(parameter.params, names);
      }
    }
    parameters(owner.raw.params);
  }
  if (config.childPageAnchors) addUnambiguousChildPageAnchors(symbols, all, legacy);
  const symbolIds = new Map();
  for (const symbol of symbols) {
    if (!symbolIds.has(symbol.id)) symbolIds.set(symbol.id, []);
    symbolIds.get(symbol.id).push(symbol);
  }
  for (const [id, entries] of symbolIds) {
    if (entries.length < 2) continue;
    for (const entry of entries) {
      entry.aliases.push(id);
      entry.id = `${id}::owner-${hash(entry.url).slice(0, 10)}`;
    }
  }
  return { config, base, roots, records: all, symbols, overloadGroups, sourceOccurrences };
}

function rewriteTree(tree, resolver) {
  function visit(value, from = '', context = '') {
    if (Array.isArray(value)) return value.map((v, i) => visit(v, from, `${context}[${i}]`));
    if (value && typeof value === 'object') {
      const id = value.fqdn || from;
      return Object.fromEntries(Object.entries(value).map(([key, entry]) => {
        // fqdn is the record identity. root_fqdn is the public getDoc owner
        // and is not a prose link. Android and Web snapshots do not have it.
        if (key === 'fqdn' || key === 'root_fqdn') return [key, entry];
        return [key, visit(entry, id, context ? `${context}.${key}` : key)];
      }));
    }
    if (typeof value !== 'string') return value;
    let text = value.replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)');
    text = rewriteMarkdownLinks(text, (target, where) => resolver.resolve(target, from, where), context);
    // Bare explicit source URLs/identifiers are references too (not arbitrary type names).
    if (/^(?:references\.[\w.-]+|\/docs\/[^\s]+|https?:\/\/[^\s]+)$/.test(text)) return resolver.resolve(text, from, context);
    return text;
  }
  return visit(tree);
}

// Sidebar labels are API names (`raw.title`), never `Name (kind)`.
// `refineVoxdocNavigation` may nest pages that own other pages and retitle
// Android package sections. It must keep every public route. Each page record
// exposes `raw.title`, `raw.kind`, `raw.fqdn`, `relative`, `file`, `url`,
// `isPage`, `parent`, and `children`.
function makeNavigation(model) {
  const pagePath = record => `docs/pages/api-reference/${model.config.route}/${record.file}`;
  function forContainer(record, parentRelative = '') {
    const pages = [];
    function descendants(node) {
      for (const child of node.children) {
        if (!child.isPage) continue;
        if (CONTAINERS.has(child.raw.kind)) pages.push(forContainer(child, record.relative));
        else {
          pages.push({ page: child.raw.title, path: pagePath(child), slug: child.relative.slice(record.relative.length + 1) });
          descendants(child);
        }
      }
    }
    descendants(record);
    return { section: record.raw.title, slug: parentRelative ? record.relative.slice(parentRelative.length + 1) : record.relative, contents: [{ page: 'Overview', path: pagePath(record), slug: 'overview' }, ...pages] };
  }
  const route = model.config.route;
  return {
    section: model.config.title,
    slug: route,
    contents: [
      withL2Icon({ page: 'Overview', path: `docs/pages/api-reference/${route}/overview.mdx`, slug: 'overview' }, model.config),
      ...model.roots.map(root => withL2Icon(CONTAINERS.has(root.raw.kind) ? forContainer(root) : { page: root.raw.title, path: pagePath(root), slug: root.relative }, model.config)),
    ],
  };
}

function androidLoggingRedirects(model) {
  // Android SDK 3.4.0 publishes logging as a top-level package. Keep the
  // previously published Core Logging URLs working.
  const paths = ['overview', 'filelogger', 'logger', 'logging', 'loglevel'];
  return paths.map(suffix => {
    const destination = `${model.base}/android/sdk/logging/${suffix}`;
    if (!model.records.some(record => record.isPage && record.url === destination)) {
      throw new Error(`Android Logging redirect has no target: ${destination}`);
    }
    return { source: `${model.base}/android/sdk/core/logging/${suffix}`, destination };
  });
}

function addUnambiguousChildPageAnchors(symbols, records, legacy) {
  const symbolById = new Map(symbols.map(symbol => [symbol.id, symbol]));
  for (const record of records) {
    if (!record.isPage || !record.parent) continue;
    const symbol = symbolById.get(record.id);
    if (!symbol) continue;
    for (const alias of [`${legacy(record.parent.relative)}#${last(record.raw.fqdn)}`, `${legacy(record.parent.relative)}#${segment(record.raw.title)}`]) {
      const taken = symbols.some(item => item !== symbol && (item.id === alias || item.aliases.includes(alias)));
      if (!taken && !symbol.aliases.includes(alias)) symbol.aliases.push(alias);
    }
  }
}

function samePageResolver(resolver, symbols) {
  return {
    edges: resolver.edges,
    resolve(target, from = '', context = '') {
      if (typeof target === 'string' && /^#[A-Za-z0-9_-]+$/.test(target)) {
        const owners = symbols.filter(symbol => symbol.id === from || symbol.aliases?.includes(from));
        const pages = [...new Set(owners.map(symbol => symbol.url.split('#')[0]))];
        const anchor = target.slice(1).toLowerCase();
        const hits = pages.length === 1
          ? symbols.filter(symbol => symbol.url.startsWith(`${pages[0]}#`) && symbol.url.split('#')[1]?.toLowerCase() === anchor)
          : [];
        if (hits.length === 1) {
          resolver.edges.push({ from, target, url: hits[0].url, status: 'resolved', context, reason: 'same-page-fragment' });
          return hits[0].url;
        }
        if (hits.length > 1 || pages.length > 1) {
          resolver.edges.push({ from, target, url: target, status: 'unresolved', context, reason: 'ambiguous' });
          return target;
        }
      }
      return resolver.resolve(target, from, context);
    },
  };
}

export function generateVoxdoc({ platform, inputPath, config = platformsById()[platform], sourceAliasCorrections }) {
  if (!config) throw new Error(`Unknown platform ${platform}`);
  const snapshotPath = config.snapshot ? path.join(REPO, config.snapshot) : path.join(HERE, 'input', `${platform}.json`);
  const bytes = fs.readFileSync(inputPath ?? snapshotPath);
  if (config.sha256 && hash(bytes) !== config.sha256) throw new Error(`Snapshot checksum mismatch for ${platform}`);
  const source = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  const usesPinnedAndroid = platform === 'android' && (!inputPath || path.resolve(inputPath) === path.resolve(snapshotPath));
  const tree = config.prepareTree ? config.prepareTree(source) : source;
  const originalModel = buildModel(tree, config);
  const aliasTable = JSON.parse(fs.readFileSync(path.join(HERE, 'source-aliases.json'), 'utf8'));
  const sharedAliases = Object.prototype.hasOwnProperty.call(aliasTable, platform) ? aliasTable[platform] : null;
  const localAliases = config.sourceAliases
    ? JSON.parse(fs.readFileSync(path.join(REPO, config.sourceAliases), 'utf8'))
    : null;
  const inlineAliases = Array.isArray(config.sourceAliasCorrections) ? config.sourceAliasCorrections : null;
  const derivedAliases = typeof config.aliases === 'function' ? config.aliases(source) : null;
  let aliasCorrections = sourceAliasCorrections ?? null;
  if (aliasCorrections == null) {
    if (sharedAliases == null && localAliases == null && inlineAliases == null && derivedAliases == null) {
      throw new Error(`Missing strict source alias list for ${platform}`);
    }
    if (localAliases != null && !Array.isArray(localAliases)) throw new Error(`Local source alias list for ${platform} must be an array`);
    if (derivedAliases != null && !Array.isArray(derivedAliases)) throw new Error(`Derived source alias list for ${platform} must be an array`);
    aliasCorrections = [...(sharedAliases || []), ...(localAliases || []), ...(inlineAliases || []), ...(derivedAliases || [])];
  }
  if (!Array.isArray(aliasCorrections)) throw new Error(`Source alias list for ${platform} must be an array`);
  for (const correction of aliasCorrections) {
    const candidates = originalModel.symbols.filter(symbol => symbol.id === correction.id);
    if (candidates.length !== 1) throw new Error(`Source alias correction must name one actual symbol: ${correction.id}`);
    candidates[0].aliases.push(correction.alias);
  }
  const resolver = createResolver(originalModel.symbols, {
    caseInsensitiveAliases: true,
    legacyReferencePrefixes: [`/docs/references/${config.reference}`],
    ...(config.externalReferences ? { externalReferences: config.externalReferences } : {}),
    ...(config.resolvedReferences ? { resolvedReferences: config.resolvedReferences } : {}),
  });
  const activeResolver = config.samePageFragments ? samePageResolver(resolver, originalModel.symbols) : resolver;
  const rewritten = rewriteTree(tree, activeResolver);
  const model = buildModel(rewritten, config);
  // The public identity hash must depend on source declarations, never rewritten URLs.
  for (let i = 0; i < model.records.length; i++) {
    const source = originalModel.records[i];
    Object.assign(model.records[i], { id: source.id, anchor: source.anchor, url: source.url, file: source.file });
  }
  model.symbols = originalModel.symbols;
  const pages = new Map();
  for (const record of model.records.filter(record => record.isPage)) pages.set(record.file, renderPage(record, model));
  pages.set('overview.mdx', renderOverview(model));
  const stats = {
    sourceSymbolOccurrences: originalModel.sourceOccurrences.length,
    uniqueSourceSymbols: model.records.length,
    generatedPages: pages.size,
    symbols: model.symbols.length,
    overloadGroups: model.overloadGroups.length,
    rawReferenceEdges: resolver.edges.length,
    resolved: resolver.edges.filter(edge => edge.status === 'resolved').length,
    external: resolver.edges.filter(edge => edge.status === 'external').length,
    unresolved: resolver.edges.filter(edge => edge.status === 'unresolved').length,
  };
  const coverage = { sourceIdentifierOccurrences: 0, uniqueSourceIdentifiers: 0, sourceKinds: Object.create(null), missingSourceIdentifiers: [] };
  const sourceIdentifiers = new Set();
  function census(value) {
    if (Array.isArray(value)) return value.forEach(census);
    if (!value || typeof value !== 'object') return;
    if (value.fqdn) { coverage.sourceIdentifierOccurrences++; sourceIdentifiers.add(value.fqdn); }
    if (value.kind) coverage.sourceKinds[value.kind] = (coverage.sourceKinds[value.kind] || 0) + 1;
    Object.values(value).forEach(census);
  }
  census(tree);
  coverage.uniqueSourceIdentifiers = sourceIdentifiers.size;
  const represented = new Set(model.symbols.flatMap(symbol => [symbol.id, ...symbol.aliases]));
  coverage.missingSourceIdentifiers = [...sourceIdentifiers].filter(id => !represented.has(id));
  if (coverage.missingSourceIdentifiers.length) throw new Error(`Unrepresented source identifiers: ${coverage.missingSourceIdentifiers.join(', ')}`);
  const extraRedirects = typeof config.redirects === 'function' ? config.redirects(model) : [];
  const redirects = [...(usesPinnedAndroid ? androidLoggingRedirects(model) : []), ...extraRedirects];
  const provenance = {
    repository: config.repository,
    revision: config.revision,
    sourcePath: config.sourcePath,
    format: 'VoxDoc JSON',
    sha256: hash(bytes),
    input: config.snapshot || `scripts/sdk-reference/voxdoc/input/${platform}.json`,
  };
  if (config.version) provenance.version = config.version;
  if (config.publicTag) provenance.publicTag = config.publicTag;
  if (config.provenanceNote) provenance.note = config.provenanceNote;
  const manifest = {
    schemaVersion: 1, platform, navigation: refineVoxdocNavigation(applyKindIcons(applyWebSdkIcons(makeNavigation(model), model), model), model), symbols: model.symbols, edges: resolver.edges, stats,
    overloadGroups: originalModel.overloadGroups.map(group => ({ id: group.id, original: group.fqdn, url: group.url, overloads: group.entries.map(entry => ({ id: entry.id, url: entry.url, signature: plainDeclaration(entry.raw, config.language, config.declarationKeywords) })) })),
    provenance,
    sourceAliasCorrections: aliasCorrections,
    coverage,
    ...(redirects.length ? { redirects } : {}),
    ...(config.placement ? { placement: config.placement } : {}),
    ...(typeof config.manifestExtras === 'function' ? config.manifestExtras(source) : {}),
  };
  return { ...manifest, manifest, pages };
}

function writeResult(result, check) {
  const config = platformsById()[result.platform];
  const root = path.join(REPO, 'fern/docs/pages/api-reference', config.route);
  const report = config.report
    ? path.join(REPO, 'scripts/sdk-reference', config.report)
    : path.join(HERE, 'reports', `${result.platform}.json`);
  const intended = new Map([...result.pages].map(([file, text]) => [path.join(root, file), text]));
  intended.set(report, JSON.stringify(result.manifest, null, 2) + '\n');
  const drift = [];
  for (const [file, text] of intended) {
    if (check) { if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) drift.push(path.relative(REPO, file)); }
    else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text, 'utf8'); }
  }
  const stale = [];
  function walk(directory) {
    if (!fs.existsSync(directory)) return;
    for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, item.name);
      if (item.isDirectory()) walk(file);
      else if (file.endsWith('.mdx') && !intended.has(file)) stale.push(file);
    }
  }
  walk(root);
  if (check) drift.push(...stale.map(file => path.relative(REPO, file)));
  else {
    for (const file of stale) fs.unlinkSync(file);
    removeEmptyDirectories(root);
  }
  if (drift.length) throw new Error(`Generated VoxDoc output differs: ${drift.join(', ')}`);
}

function removeEmptyDirectories(directory) {
  if (!fs.existsSync(directory)) return;
  for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
    if (item.isDirectory()) removeEmptyDirectories(path.join(directory, item.name));
  }
  if (fs.readdirSync(directory).length === 0) fs.rmdirSync(directory);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const platformArg = args.indexOf('--platform');
  const platforms = platformArg >= 0 ? [args[platformArg + 1]] : Object.keys(platformsById());
  let failed = false;
  for (const platform of platforms) {
    const result = generateVoxdoc({ platform });
    writeResult(result, args.includes('--check'));
    const rewriteGuides = platformsById()[platform].rewriteGuides;
    if (typeof rewriteGuides === 'function') rewriteGuides(REPO, result.symbols, { check: args.includes('--check') });
    console.log(JSON.stringify({ platform, ...result.stats }));
    if (result.stats.unresolved) {
      console.error(`Unresolved ${platform} SDK references; see scripts/sdk-reference/voxdoc/reports/${platform}.json`);
      failed = true;
    }
  }
  if (failed) process.exitCode = 1;
}
