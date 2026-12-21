/**
 * Curated reference model for VoxEngine API Reference rendering.
 *
 * The parser owns API truth from `voxengine.d.ts`; this layer owns presentation:
 * grouped navigation, consolidated pages, related guide cards, and provider
 * payload enrichments that cannot be inferred from TypeScript declarations.
 */

import { isVendorDeniedName, isVendorDeniedSymbol } from '../../../shared/int-vendor-filter.mjs';
import { toKebab } from './slug-utils.mjs';

const VOXENGINE_BASE = '/api-reference/voxengine';

/**
 * Top-level symbols that must never appear in the generated VoxEngine API
 * Reference navigation or uncategorized pages (IVR / legacy avatar surfaces).
 */
export const SYMBOL_REFERENCE_DENYLIST = new Set(['IVR', 'IVRState', 'VoximplantAvatar', 'VoiceAvatar']);

/**
 * Enum members that would point readers back to intentionally removed API
 * Reference surfaces.
 */
export const SYMBOL_MEMBER_REFERENCE_DENYLIST = new Map([
  ['Modules', new Set(['Avatar', 'IVR'])],
]);

export function isDeniedReferenceSymbol(symbol) {
  if (!symbol) return false;
  if (symbol.name && SYMBOL_REFERENCE_DENYLIST.has(symbol.name)) return true;
  return isVendorDeniedSymbol(symbol);
}

export function isDeniedReferenceName(name, qualifiedName = '') {
  if (name && SYMBOL_REFERENCE_DENYLIST.has(name)) return true;
  return isVendorDeniedName(name, qualifiedName);
}

/** Nav tokens that are not IR symbols (see `globalFunctionsPage`). */
const SYNTHETIC_NAV_ITEMS = new Map([
  [
    'ScenarioGlobals',
    (config) => {
      const page = config.globalFunctionsPage;
      if (!page?.slug) return null;
      return {
        page: page.title || 'Scenario globals',
        path: `docs/pages/api-reference/voxengine/${page.slug}.mdx`,
      };
    },
  ],
]);

const toKebabCase = toKebab;

function slugifyForAnchor(symbol) {
  const last = String(symbol || '').split('.').pop() || '';
  return last.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Standalone doc URL for a symbol (matches `mdx-renderer.mjs` `symbolToDocUrl`).
 */
function symbolToStandaloneUrl(sym, symbols) {
  if (!sym) return null;
  if (sym.slug && sym.pagePath && !sym.pagePath.endsWith('/index.mdx')) {
    return `${VOXENGINE_BASE}/${sym.slug}`;
  }
  if (sym.kind === 'interface' && sym.parentNamespace) {
    const parent = symbols.get(sym.parentNamespace);
    if (parent?.slug) return `${VOXENGINE_BASE}/${parent.slug}/${toKebabCase(sym.name)}`;
  }
  if (sym.kind === 'class' || sym.kind === 'enum') {
    if (sym.slug) return `${VOXENGINE_BASE}/${sym.slug}`;
  }
  return null;
}

/**
 * Public URL for a consolidated page host symbol (namespace index or top-level class).
 */
function consolidatedPageBaseUrl(hostSym) {
  if (!hostSym?.slug) return null;
  if (hostSym.pagePath?.endsWith('/index.mdx')) {
    return `${VOXENGINE_BASE}/${hostSym.slug}`;
  }
  return `${VOXENGINE_BASE}/${hostSym.slug}`;
}

function collectConsumedSymbolNames(page) {
  const names = [];
  for (const section of page.sections || []) {
    if (section.type === 'tabbedEventEnums') {
      for (const tab of section.tabs || []) {
        if (tab.symbol) names.push(tab.symbol);
        if (tab.eventMapInterface) names.push(tab.eventMapInterface);
      }
      continue;
    }
    if (section.type === 'tabbedInterfaces') {
      for (const tab of section.tabs || []) {
        for (const s of tab.symbols || []) names.push(s);
      }
      continue;
    }
    if (section.type === 'inheritedEvents') {
      if (section.eventMapInterface) names.push(section.eventMapInterface);
      continue;
    }
    if (section.type === 'tabbedClassMethods') {
      for (const tab of section.tabs || []) {
        if (tab.symbol) names.push(tab.symbol);
      }
      continue;
    }
    if (section.symbol) {
      // Never mark the host page's own symbol as consumed: that would hide it
      // from buildNavNode and the entire consolidated page disappears from the
      // sidebar (this happens for `usage`, `namespaceFunctions`, `classMethods`
      // sections that all reference the host symbol — Grok, Inworld, etc).
      if (section.symbol === page.symbol) {
        /* host symbol — keep it visible in nav */
      } else {
        names.push(section.symbol);
      }
    }
    if (section.eventMapInterface) names.push(section.eventMapInterface);
    for (const s of section.symbols || []) names.push(s);
  }
  return names.filter(Boolean);
}

function buildConsumedUrlRewrites(pages, symbols) {
  const map = new Map();
  for (const page of pages) {
    const host = symbols.get(page.symbol);
    const base = consolidatedPageBaseUrl(host);
    if (!base) continue;

    const consumedNames = new Set();
    for (const name of collectConsumedSymbolNames(page)) {
      const sym = symbols.get(name);
      if (sym) consumedNames.add(sym.qualifiedName || sym.name);
    }

    for (const qn of consumedNames) {
      const sym = symbols.get(qn);
      if (!sym) continue;
      const oldUrl = symbolToStandaloneUrl(sym, symbols);
      if (!oldUrl || oldUrl === base) continue;
      const anchor = slugifyForAnchor(qn);
      const destination = `${base}#${anchor}`;
      map.set(oldUrl, destination);
    }
  }
  return map;
}

export function buildReferenceModel(ir, config = {}) {
  const symbols = collectSymbols(ir);
  const pages = config.pages || [];
  const consolidatedByPath = new Map();
  const consolidatedSymbols = new Set();
  const consumedSymbols = new Set();

  for (const page of pages) {
    const symbol = symbols.get(page.symbol);
    if (!symbol?.pagePath) continue;
    if (isDeniedReferenceSymbol(symbol)) continue;
    consolidatedByPath.set(symbol.pagePath, page);
    consolidatedSymbols.add(symbol.qualifiedName || symbol.name);
    collectConsumedSymbols(page, symbols, consumedSymbols);
  }

  const consumedUrlRewrites = buildConsumedUrlRewrites(pages, symbols);
  const emptyTypes = buildEmptyTypePageModel(config, symbols);
  const navigationInfo = buildConfiguredNavigation(
    ir,
    config,
    symbols,
    consolidatedSymbols,
    consumedSymbols,
    emptyTypes,
  );
  const publicUrlRedirects = new Map(emptyTypes.publicUrlRedirects || []);
  for (const [source, destination] of navigationInfo.leafOverviewRedirects || []) {
    publicUrlRedirects.set(source, destination);
  }

  return {
    config,
    symbols,
    consolidatedByPath,
    consolidatedSymbols,
    consumed: consumedSymbols,
    consumedUrlRewrites,
    publicUrlRedirects,
    redirectedSymbols: emptyTypes.redirectedSymbols,
    emptyTypeSeeAlso: emptyTypes.seeAlsoBySymbol,
    emptyTypeSlugOverrides: emptyTypes.slugOverrides,
    providerPayloads: new Map(Object.entries(config.providerPayloads || {})),
    methodPayloads: new Map(Object.entries(config.methodPayloads || {})),
    objectFieldPayloads: new Map(Object.entries(config.objectFieldPayloads || {})),
    navigation: navigationInfo.navigation,
    uncategorized: navigationInfo.uncategorized,
  };
}

function publicUrlForSymbol(symbol) {
  if (!symbol?.slug) return null;
  return `${VOXENGINE_BASE}/${symbol.slug}`;
}

function addSymbolKeys(target, symbol, value) {
  const qualified = symbol.qualifiedName || symbol.name;
  if (qualified) {
    if (target instanceof Set) target.add(qualified);
    else target.set(qualified, value);
  }
  if (symbol.name && symbol.name !== qualified) {
    if (target instanceof Set) target.add(symbol.name);
    else target.set(symbol.name, value);
  }
}

/**
 * Presentation for empty branded classes (`declare class X {}`).
 * Values live on a sibling *List namespace, not on the class itself.
 */
function buildEmptyTypePageModel(config, symbols) {
  const redirectedSymbols = new Set();
  const redirectHrefBySymbol = new Map();
  const seeAlsoBySymbol = new Map();
  const publicUrlRedirects = new Map();
  const slugOverrides = new Map();

  for (const [name, spec] of Object.entries(config.emptyTypePages || {})) {
    const mode = spec?.mode;
    if (mode !== 'see-also' && mode !== 'redirect') {
      throw new Error(`emptyTypePages.${name}: mode must be "see-also" or "redirect"`);
    }
    if (!spec?.target) {
      throw new Error(`emptyTypePages.${name}: target is required`);
    }
    const source = symbols.get(name);
    const target = symbols.get(spec.target);
    if (!source) {
      throw new Error(`emptyTypePages.${name}: source symbol not found in typings`);
    }
    if (!target) {
      throw new Error(`emptyTypePages.${name}: target symbol "${spec.target}" not found in typings`);
    }
    const sourceUrl = publicUrlForSymbol(source);
    const targetUrl = publicUrlForSymbol(target);
    if (!sourceUrl || !targetUrl) {
      throw new Error(`emptyTypePages.${name}: missing slug for source or target`);
    }

    if (mode === 'redirect') {
      addSymbolKeys(redirectedSymbols, source);
      addSymbolKeys(redirectHrefBySymbol, source, targetUrl);
      publicUrlRedirects.set(sourceUrl, targetUrl);
      addSymbolKeys(slugOverrides, source, targetUrl);
    } else {
      addSymbolKeys(seeAlsoBySymbol, source, {
        targetName: target.name,
        href: targetUrl,
      });
    }
  }

  return {
    redirectedSymbols,
    redirectHrefBySymbol,
    seeAlsoBySymbol,
    publicUrlRedirects,
    slugOverrides,
  };
}

function collectConsumedSymbols(page, symbols, consumedSymbols) {
  for (const name of collectConsumedSymbolNames(page)) {
    const symbol = symbols.get(name);
    if (symbol) consumedSymbols.add(symbol.qualifiedName || symbol.name);
  }
}

function collectSymbols(ir) {
  const symbols = new Map();

  function add(symbol) {
    if (!symbol) return;
    if (symbol.qualifiedName) symbols.set(symbol.qualifiedName, symbol);
    if (symbol.name && !symbols.has(symbol.name)) symbols.set(symbol.name, symbol);
  }

  function walkNamespace(ns) {
    add(ns);
    ns.classes?.forEach(add);
    ns.privateClasses?.forEach(add);
    ns.enums?.forEach(add);
    ns.interfaces?.forEach(add);
    ns.privateInterfaces?.forEach(add);
    ns.functions?.forEach(add);
    ns.typeAliases?.forEach(add);
    ns.subNamespaces?.forEach(walkNamespace);
  }

  ir.classes?.forEach(add);
  ir.privateClasses?.forEach(add);
  ir.enums?.forEach(add);
  ir.interfaces?.forEach(add);
  ir.privateInterfaces?.forEach(add);
  ir.functions?.forEach(add);
  ir.typeAliases?.forEach(add);
  ir.namespaces?.forEach(walkNamespace);

  return symbols;
}

function buildConfiguredNavigation(ir, config, symbols, consolidatedSymbols, consumedSymbols, emptyTypes = null) {
  if (!config.navigation?.groups?.length) {
    return { navigation: null, uncategorized: [], leafOverviewRedirects: new Map() };
  }

  const navOverrides = new Map(Object.entries(config.navigation?.overrides || {}));
  const leafOverviewRedirects = new Map();
  const seen = new Set();
  const overview = {
    page: 'Overview',
    path: 'docs/pages/api-reference/voxengine/overview.mdx',
  };
  if (config.navigation?.overviewIcon) overview.icon = config.navigation.overviewIcon;
  const contents = [overview];

  for (const group of config.navigation.groups) {
    // `group.slug` stays in the config as the stable group id. Fern drops a
    // slug that sits next to `skip-slug: true`, so omit it from the nav node.
    const section = { section: group.section };
    if (!group.skipSlug) section.slug = group.slug;
    if (group.icon) section.icon = group.icon;
    section.contents = [];
    if (group.skipSlug) section['skip-slug'] = true;

    for (const item of group.items || []) {
      if (isDeniedReferenceName(item)) continue;
      const synthetic = SYNTHETIC_NAV_ITEMS.get(item);
      if (synthetic) {
        const navNode = synthetic(config);
        if (navNode) section.contents.push(navNode);
        continue;
      }
      const symbol = symbols.get(item);
      if (!symbol) continue;
      const navNode = buildNavNode(
        symbol,
        consolidatedSymbols,
        consumedSymbols,
        navOverrides,
        emptyTypes,
        leafOverviewRedirects,
      );
      if (!navNode) continue;
      markSeen(symbol, seen);
      section.contents.push(navNode);
    }

    if (section.contents.length > 0) contents.push(section);
  }

  const uncategorized = buildUncategorized(
    ir,
    seen,
    consolidatedSymbols,
    consumedSymbols,
    navOverrides,
    emptyTypes,
    leafOverviewRedirects,
  );
  if (uncategorized.length > 0 && config.navigation?.allowOther === true) {
    contents.push({
      section: 'Other',
      'skip-slug': true,
      contents: uncategorized,
    });
  }

  return {
    navigation: decorateVoxEngineNavigation({
      section: 'VoxEngine',
      slug: 'voxengine',
      collapsed: true,
      contents,
    }, symbols),
    uncategorized,
    leafOverviewRedirects,
  };
}

const VOXENGINE_KIND_ICONS = {
  class: 'fa-duotone fa-cube',
  enum: 'fa-duotone fa-list-ol',
  interface: 'fa-duotone fa-brackets-curly',
  namespace: 'fa-duotone fa-folder',
  function: 'fa-duotone fa-code',
  type: 'fa-duotone fa-brackets-curly',
};

function voxengineFolderIcon(title) {
  const name = String(title ?? '');
  if (name === 'Events' || name.endsWith('Events')) return 'fa-duotone fa-bolt';
  if (name === 'Errors' || name.endsWith('Errors')) return 'fa-duotone fa-circle-exclamation';
  return 'fa-duotone fa-folder';
}

function voxenginePageIcon(node, kindByPath) {
  if (node.icon) return node.icon;
  if (node.page === 'Overview') return 'fa-duotone fa-book-open';
  if (node.page === 'Scenario globals') return 'fa-duotone fa-code';
  if (node.page === 'Modules') return 'fa-duotone fa-layer-group';
  const kind = kindByPath.get(node.path);
  return VOXENGINE_KIND_ICONS[kind] ?? 'fa-duotone fa-file-lines';
}

/** Fill missing VoxEngine sidebar icons and collapse nested sections after generation. */
export function decorateVoxEngineNavigation(navigation, symbols) {
  if (!navigation) return navigation;
  const kindByPath = new Map();
  for (const symbol of symbols?.values?.() || []) {
    if (!symbol?.pagePath) continue;
    kindByPath.set(`docs/pages/api-reference/${symbol.pagePath}`, symbol.kind);
  }
  function visit(node, nested) {
    if (!node || typeof node !== 'object') return node;
    if (node.section) {
      if (node.collapsed == null) node.collapsed = true;
      if (nested && !node.icon) node.icon = voxengineFolderIcon(node.section);
      node.contents = (node.contents || []).map((child) => visit(child, true));
      return node;
    }
    if (node.page) node.icon = voxenginePageIcon(node, kindByPath);
    return node;
  }
  return visit(navigation, false);
}

function buildUncategorized(
  ir,
  seen,
  consolidatedSymbols,
  consumedSymbols,
  navOverrides = new Map(),
  emptyTypes = null,
  leafOverviewRedirects = null,
) {
  const topItems = [
    ...(ir.classes || []),
    ...(ir.enums || []),
    ...(ir.namespaces || []),
  ].sort((a, b) => a.name.localeCompare(b.name));

  return topItems
    .filter((symbol) => {
      if (isDeniedReferenceSymbol(symbol)) return false;
      const key = symbol.qualifiedName || symbol.name;
      return !seen.has(key) && !consumedSymbols.has(key);
    })
    .map((symbol) =>
      buildNavNode(
        symbol,
        consolidatedSymbols,
        consumedSymbols,
        navOverrides,
        emptyTypes,
        leafOverviewRedirects,
      ),
    )
    .filter(Boolean);
}

function markSeen(symbol, seen) {
  seen.add(symbol.qualifiedName || symbol.name);
}

function buildNavNode(
  symbol,
  consolidatedSymbols,
  consumedSymbols,
  navOverrides = new Map(),
  emptyTypes = null,
  leafOverviewRedirects = null,
) {
  const key = symbol.qualifiedName || symbol.name;
  if (isDeniedReferenceSymbol(symbol)) return null;
  if (consumedSymbols.has(key)) return null;

  const navOverride = navOverrides.get(key);
  const redirectHref = emptyTypes?.redirectHrefBySymbol?.get(key);
  if (redirectHref) {
    return applyNavOverride({
      link: symbol.name,
      href: redirectHref,
    }, navOverride);
  }

  if (consolidatedSymbols.has(key) && symbol.pagePath) {
    return applyNavOverride({
      page: symbol.name,
      path: `docs/pages/api-reference/${symbol.pagePath}`,
    }, navOverride);
  }

  if (symbol.kind === 'namespace') {
    return applyNavOverride(
      buildNamespaceNavNode(
        symbol,
        consolidatedSymbols,
        consumedSymbols,
        navOverrides,
        emptyTypes,
        leafOverviewRedirects,
      ),
      navOverride,
    );
  }

  if (!symbol.pagePath) return null;
  return applyNavOverride({
    page: symbol.name,
    path: `docs/pages/api-reference/${symbol.pagePath}`,
  }, navOverride);
}

function applyNavOverride(node, override) {
  if (!override) return node;
  const cloned = JSON.parse(JSON.stringify(override));
  if (cloned.section || cloned.contents || cloned.page || cloned.path) return cloned;
  return { ...node, ...cloned };
}

function buildNamespaceNavNode(
  ns,
  consolidatedSymbols,
  consumedSymbols,
  navOverrides = new Map(),
  emptyTypes = null,
  leafOverviewRedirects = null,
) {
  const childNodes = [];
  const items = [
    ...(ns.classes || []),
    ...(ns.enums || []),
    ...(ns.subNamespaces || []),
  ].sort((a, b) => a.name.localeCompare(b.name));

  for (const item of items) {
    const navNode = buildNavNode(
      item,
      consolidatedSymbols,
      consumedSymbols,
      navOverrides,
      emptyTypes,
      leafOverviewRedirects,
    );
    if (navNode) childNodes.push(navNode);
  }

  if (childNodes.length === 0) {
    const url = publicUrlForSymbol(ns);
    if (url && leafOverviewRedirects) {
      leafOverviewRedirects.set(`${url}/overview`, url);
    }
    return {
      page: ns.name,
      path: `docs/pages/api-reference/${ns.pagePath}`,
      slug: ns.slug.split('/').pop(),
    };
  }

  return {
    section: ns.name,
    slug: ns.slug.split('/').pop(),
    contents: [
      {
        page: 'Overview',
        path: `docs/pages/api-reference/${ns.pagePath}`,
      },
      ...childNodes,
    ],
  };
}
