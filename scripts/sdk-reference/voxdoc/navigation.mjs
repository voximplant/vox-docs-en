// Sidebar nesting for VoxDoc references.
//
// Fern docs.yml (fern-api 5.242) does not allow `contents` on a page.
// A section may set `path`: that file opens when the section is clicked,
// and its slug is the URL prefix of `contents` unless `skip-slug` is set.
// `sidebar-title` is not set. The sidebar label is the navigation page or
// section name (the API name, or an Android package label such as "Video Effects").
// The page H1 is the frontmatter title, also the API name, without a kind suffix.
//
// Orchestrator patch for generate.mjs, after `makeNavigation` exists:
//
//   import { refineVoxdocNavigation } from './navigation.mjs';
//   navigation: refineVoxdocNavigation(makeNavigation(model), model),

const CONTAINERS = new Set(['ref_folder', 'module']);
const ANDROID_PACKAGE_PREFIX = 'com.voximplant.android.sdk.';
const SECTION_EXTRA_KEYS = ['icon', 'hidden', 'availability', 'viewers', 'orphaned', 'feature-flag', 'profile'];
const API_REFERENCE_TAB = ['api-reference'];

export function androidModuleLabel(title) {
  if (typeof title !== 'string' || !title.startsWith(ANDROID_PACKAGE_PREFIX)) return title;
  const rest = title.slice(ANDROID_PACKAGE_PREFIX.length);
  if (!/^[a-z0-9]+(?:\.[a-z0-9]+)*$/.test(rest)) return title;
  return rest.split('.').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
}

export function joinRoute(parts) {
  return '/' + parts.filter(Boolean).join('/').replaceAll(/\/{2,}/g, '/');
}

/** Same route composition as scripts/sdk-reference/check-output.mjs. */
export function collectNavigationRoutes(nodes, prefix = []) {
  const routes = new Map();
  function add(route, docPath) {
    if (routes.has(route) && routes.get(route) !== docPath) throw new Error(`Route collision: ${route}`);
    routes.set(route, docPath);
  }
  function visit(list, prefixParts) {
    for (const node of list || []) {
      if (node.section) {
        const next = node['skip-slug'] ? prefixParts : [...prefixParts, node.slug];
        if (node.path) add(joinRoute(next), node.path);
        visit(node.contents, next);
      } else if (node.page) {
        const parts = node.path.replace(/^docs\/pages\//, '').replace(/\.mdx$/, '').split('/');
        const inferred = parts.at(-1) === 'index' ? parts.at(-2) : parts.at(-1);
        if (node.slug) add(joinRoute([...prefixParts, node.slug]), node.path);
        else if (node.path.endsWith('/index.mdx') && node.page === 'Overview') {
          add(joinRoute(prefixParts), node.path);
          add(joinRoute([...prefixParts, 'overview']), node.path);
        } else add(joinRoute([...prefixParts, inferred]), node.path);
      } else if (!node.link && !node.api && !node.changelog) {
        throw new Error(`Unsupported navigation node: ${Object.keys(node).join(', ')}`);
      }
    }
  }
  visit(nodes, prefix);
  return routes;
}

function pageChildren(record) {
  return (record.children || []).filter(child => child.isPage);
}

function descendantHasOwnedPages(record) {
  for (const child of pageChildren(record)) {
    if (!CONTAINERS.has(child.raw.kind) && pageChildren(child).length) return true;
    if (descendantHasOwnedPages(child)) return true;
  }
  return false;
}

function ownershipSlug(record, parent) {
  if (!parent) return record.relative;
  const prefix = `${parent.relative}/`;
  if (!record.relative.startsWith(prefix)) {
    throw new Error(`Owned page ${record.relative} is outside ${parent.relative}`);
  }
  return record.relative.slice(prefix.length);
}

function pagePath(model, record) {
  return `docs/pages/api-reference/${model.config.route}/${record.file}`;
}

function copySectionExtras(node) {
  const extras = {};
  for (const key of SECTION_EXTRA_KEYS) if (node[key] != null) extras[key] = node[key];
  return extras;
}

function sectionAsPage(section) {
  return { page: section.section, path: section.path, slug: section.slug, ...copySectionExtras(section) };
}

function indexNavigation(navigation) {
  const pages = new Map();
  const sectionsByOverview = new Map();
  function walk(nodes, prefix) {
    for (const node of nodes || []) {
      if (!node.section && !node.page && !node.link && !node.api && !node.changelog) {
        throw new Error(`Unsupported navigation node: ${Object.keys(node).join(', ')}`);
      }
      if (node.section) {
        const next = node['skip-slug'] ? prefix : [...prefix, node.slug];
        if (node.path) pages.set(node.path, { node: sectionAsPage(node), route: joinRoute(next) });
        const overview = (node.contents || []).find(child => child.page === 'Overview' && child.slug === 'overview');
        if (overview) sectionsByOverview.set(overview.path, node);
        walk(node.contents, next);
      } else if (node.page) {
        if (!node.slug) throw new Error(`Navigation page is missing a slug: ${node.path}`);
        pages.set(node.path, { node, route: joinRoute([...prefix, node.slug]) });
      }
    }
  }
  const rootPrefix = navigation['skip-slug'] ? [] : [navigation.slug].filter(Boolean);
  walk(navigation.contents, rootPrefix);
  return { pages, sectionsByOverview, rootPrefix };
}

function requirePage(index, file) {
  const located = index.pages.get(file);
  if (!located) throw new Error(`Missing navigation page ${file}`);
  return located;
}

function assertIndexedRoute(located, parts, label) {
  const route = joinRoute(parts);
  if (located.route !== route) throw new Error(`Refusing to change public route for ${label}: ${located.route} -> ${route}`);
}

function extendChain(chain, slug, skipSlug) {
  return skipSlug ? chain : [...chain, slug];
}

function containerContents(record, model, index, chain) {
  const overview = requirePage(index, pagePath(model, record));
  assertIndexedRoute(overview, [...chain, 'overview'], `${record.relative} overview`);
  return [overview.node, ...pageChildren(record).map(child => emitRecord(child, record, model, index, chain))];
}

function emitRecord(record, parent, model, index, parentChain) {
  const slug = ownershipSlug(record, parent);
  if (CONTAINERS.has(record.raw.kind)) {
    const existing = index.sectionsByOverview.get(pagePath(model, record));
    if (!existing) throw new Error(`Missing navigation section for ${record.relative}`);
    return refineContainer(record, existing, model, index, parentChain, parent, false);
  }
  const located = requirePage(index, pagePath(model, record));
  const chain = extendChain(parentChain, slug, false);
  assertIndexedRoute(located, chain, record.relative);
  const children = pageChildren(record);
  if (!children.length) return located.node.slug === slug ? located.node : { ...located.node, slug };
  if (!located.node.page) throw new Error(`Cannot fold ${record.relative} without a sidebar page label`);
  return {
    section: located.node.page,
    path: located.node.path,
    slug,
    ...copySectionExtras(located.node),
    collapsed: true,
    contents: children.map(child => emitRecord(child, record, model, index, chain)),
  };
}

function refineContainer(record, existing, model, index, parentChain, parent, retitle) {
  const slug = ownershipSlug(record, parent);
  if (existing.slug !== slug) {
    throw new Error(`Refusing to change public container slug for ${record.raw.title}: "${existing.slug}" -> "${slug}"`);
  }
  const chain = extendChain(parentChain, slug, existing['skip-slug']);
  let next = existing;
  if (descendantHasOwnedPages(record)) next = { ...existing, contents: containerContents(record, model, index, chain) };
  if (!retitle) return next;
  const section = androidModuleLabel(record.raw.title);
  return section === next.section ? next : { ...next, section };
}

function refineTop(node, model, index) {
  if (node.page) {
    const record = model.roots.find(root => pagePath(model, root) === node.path);
    if (!record || !pageChildren(record).length) return node;
    return emitRecord(record, null, model, index, index.rootPrefix);
  }
  if (!node.section) return node;
  const record = model.roots.find(root => root.isPage && root.relative === node.slug);
  if (!record || !CONTAINERS.has(record.raw.kind)) return node;
  return refineContainer(record, node, model, index, index.rootPrefix, null, model.config.route === 'androidsdk3');
}

function assertSamePublicRoutes(before, after) {
  const left = collectNavigationRoutes([before], API_REFERENCE_TAB);
  const right = collectNavigationRoutes([after], API_REFERENCE_TAB);
  const routes = new Set([...left.keys(), ...right.keys()]);
  for (const route of routes) {
    if (left.get(route) !== right.get(route)) {
      throw new Error(`Public route changed (${left.get(route) || right.get(route)}): ${route}`);
    }
  }
}

export function refineVoxdocNavigation(navigation, model) {
  if (!navigation?.contents || !model?.config?.route || !model.roots) {
    throw new Error('refineVoxdocNavigation expects a Fern section and a VoxDoc model');
  }
  const index = indexNavigation(navigation);
  let changed = false;
  const contents = navigation.contents.map(node => {
    const next = refineTop(node, model, index);
    if (next !== node) changed = true;
    return next;
  });
  const result = changed ? { ...navigation, contents } : navigation;
  assertSamePublicRoutes(navigation, result);
  return result;
}
