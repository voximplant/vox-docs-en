#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
const DOCS_YML_PATH = path.join(REPO_ROOT, 'fern/docs.yml');
const DOCS_ROOT = path.join(REPO_ROOT, 'fern');

const docsConfig = YAML.parse(fs.readFileSync(DOCS_YML_PATH, 'utf8').replace(/^\uFEFF/, '')) || {};
const fileToRoutes = new Map();
const routeToFile = new Map();
const navigationFragmentLinks = [];
const errors = [];

function normalizeRoute(segments) {
  return `/${segments.filter(Boolean).join('/')}`.replace(/\/{2,}/g, '/');
}

function pageSlugFromPath(docPath) {
  const relative = String(docPath || '').replace(/^docs\/pages\//, '').replace(/\.mdx$/, '');
  const segments = relative.split('/');
  return segments.at(-1) === 'index' ? segments.at(-2) || '' : segments.at(-1) || '';
}

function addRoute(docPath, route) {
  if (!docPath || !route) return;
  const filePath = path.resolve(DOCS_ROOT, docPath);
  const rel = path.relative(DOCS_ROOT, filePath).replace(/\\/g, '/');
  if (!/^(?:pages\/(?:overview|voice-ai|platform|sdk|help)|docs\/pages\/api-reference)\//.test(rel) || !rel.endsWith('.mdx')) { errors.push(`Invalid routed MDX page: ${docPath}`); return; }
  const routes = fileToRoutes.get(filePath) || new Set();
  routes.add(route);
  fileToRoutes.set(filePath, routes);
  routeToFile.set(route, filePath);
}

function titleSlug(value) { return String(value || '').replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
function walkNavigation(nodes, prefix, reference = false) {
  for (const node of nodes || []) {
    if (!node || typeof node !== 'object') continue;

    if (node.link && typeof node.href === 'string' && node.href.includes('#')) {
      navigationFragmentLinks.push(node.href);
    }

    if (node.section) {
      const sectionPrefix = node['skip-slug']
        ? prefix
        : [...prefix, node.slug || (reference && node.path ? pageSlugFromPath(node.path) : titleSlug(node.section))];
      if (node.path) addRoute(node.path, normalizeRoute(sectionPrefix));
      walkNavigation(node.contents, sectionPrefix, reference);
      continue;
    }

    if (node.page) {
      const inferredSlug = reference ? pageSlugFromPath(node.path) : titleSlug(node.page);
      if (node.slug) {
        addRoute(node.path, normalizeRoute([...prefix, node.slug]));
      } else if (String(node.path || '').endsWith('/index.mdx') && node.page === 'Overview') {
        addRoute(node.path, normalizeRoute(prefix));
        addRoute(node.path, normalizeRoute([...prefix, 'overview']));
      } else {
        addRoute(node.path, normalizeRoute([...prefix, inferredSlug]));
      }
      continue;
    }

    if (node.api && node.summary) {
      addRoute(node.summary, normalizeRoute([...prefix, node.slug || titleSlug(node.api)]));
    }
  }
}

for (const tabNavigation of docsConfig.navigation || []) {
  if (!['overview', 'voice-ai', 'platform', 'sdk', 'help', 'api-reference'].includes(tabNavigation.tab)) continue;
  const tab = docsConfig.tabs?.[tabNavigation.tab];
  walkNavigation(tabNavigation.layout, [tab?.slug || tabNavigation.tab], tabNavigation.tab === 'api-reference');
}

const redirects = new Map((docsConfig.redirects || []).map(r => [r.source, r.destination]));
if (redirects.size !== (docsConfig.redirects || []).length) errors.push('Duplicate redirect source in fern/docs.yml');
for (const [source, destination] of redirects) {
  const target = new URL(destination, 'https://docs.voximplant.ai').pathname;
  if (redirects.has(target)) errors.push(`fern/docs.yml: redirect has a cycle or extra hop (${source} -> ${destination})`);
  const destinationFile = routeToFile.get(target);
  if (destinationFile) routeToFile.set(source, destinationFile);
}

function stripFencedCodeBlocks(contents) {
  return String(contents || '').replace(/\r\n/g, '\n').replace(
    /(^|\n)([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\2\3[ \t]*(?=\n|$)/g,
    (match) => match.replace(/[^\n]/g, ' '),
  );
}

function lineNumberAt(contents, index) {
  return String(contents || '').slice(0, index).split(/\r?\n/).length;
}

function headingAnchorBase(markdownHeading) {
  const raw = String(markdownHeading || '').replace(/^#{1,6}\s+/, '');
  const startsWithIcon = /^<icon\b/i.test(raw);
  let title = raw
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*]/g, '')
    .toLowerCase();
  title = startsWithIcon ? title.trimEnd() : title.trim();
  return title
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

function collectAnchors(filePath, contents) {
  const scan = stripFencedCodeBlocks(contents);
  const explicit = [];
  for (const match of scan.matchAll(/<(?:a|div|span|section|h[1-6])\b[^>]*\bid=["']([^"']+)["'][^>]*>/gi)) {
    explicit.push({ id: match[1], line: lineNumberAt(scan, match.index) });
  }

  const headingEntries = [];
  for (const match of scan.matchAll(/^#{1,6}[ \t]+[^\r\n]+$/gm)) {
    const customId = /[ \t]+\[#([^\s\]]+)\][ \t]*$/.exec(match[0]);
    if (customId) explicit.push({ id: customId[1], line: lineNumberAt(scan, match.index) });
    else headingEntries.push({ index: match.index, base: headingAnchorBase(match[0]) });
  }

  const explicitCounts = new Map();
  for (const entry of explicit) explicitCounts.set(entry.id, (explicitCounts.get(entry.id) || 0) + 1);
  for (const [id, count] of explicitCounts) {
    if (count > 1) errors.push(`${path.relative(REPO_ROOT, filePath)}: duplicate explicit anchor ${id} (${count} copies)`);
  }

  for (const match of scan.matchAll(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/gi)) {
    if (/\bid=["'][^"']+["']/i.test(match[2])) continue;
    headingEntries.push({ index: match.index, base: headingAnchorBase(`# ${match[3]}`) });
  }
  headingEntries.sort((a, b) => a.index - b.index);

  const headingCounts = new Map();
  const headings = [];
  for (const entry of headingEntries) {
    const base = entry.base;
    if (!base) continue;
    const count = headingCounts.get(base) || 0;
    headingCounts.set(base, count + 1);
    headings.push(count === 0 ? base : `${base}-${count}`);
  }

  const headingSet = new Set(headings);
  for (const id of explicitCounts.keys()) {
    if (headingSet.has(id)) {
      errors.push(`${path.relative(REPO_ROOT, filePath)}: explicit anchor duplicates a heading id (${id})`);
    }
  }

  // Fern now trims the icon's leading whitespace in generated heading ids.
  // Accept both the current visible-title ids and historical leading-hyphen ids.
  const currentIconHeadings = headingEntries.map((entry) => entry.base.replace(/^-/, ''));
  return new Set([...explicitCounts.keys(), ...headings, ...currentIconHeadings]);
}

function readRoutedPageContents(filePath) {
  const contents = fs.readFileSync(filePath, 'utf8');
  return contents.replace(/<Markdown\s+src=["']([^"']+)["']\s*\/>/g, (match, src) => {
    const snippetPath = path.resolve(DOCS_ROOT, String(src).replace(/^\//, ''));
    if (!fs.existsSync(snippetPath)) {
      errors.push(`${path.relative(REPO_ROOT, filePath)}: missing snippet ${src}`);
      return match;
    }
    return fs.readFileSync(snippetPath, 'utf8');
  });
}

const anchorsByFile = new Map();
for (const filePath of fileToRoutes.keys()) {
  if (!filePath.endsWith('.mdx') || !fs.existsSync(filePath)) { errors.push(`Routed page must exist and be MDX: ${filePath}`); continue; }
  anchorsByFile.set(filePath, collectAnchors(filePath, readRoutedPageContents(filePath)));
}

function normalizeTargetRoute(rawRoute, sourceRoute) {
  if (!rawRoute) return sourceRoute;
  if (/^https?:\/\//i.test(rawRoute)) {
    try {
      const url = new URL(rawRoute);
      const allowedHosts = new Set([
        'docs.voximplant.ai',
        'voximplant.docs.buildwithfern.com',
        'voximplant-new.docs.buildwithfern.com',
      ]);
      return allowedHosts.has(url.hostname) ? url.pathname : null;
    } catch {
      return null;
    }
  }
  if (!rawRoute.startsWith('/')) return null;
  return rawRoute.split('?')[0].replace(/\/$/, '') || '/';
}

function checkFragment({ sourceFile, sourceRoute, rawRoute, fragment, index, contents }) {
  const targetRoute = normalizeTargetRoute(rawRoute, sourceRoute);
  if (!targetRoute) return;
  const targetFile = routeToFile.get(targetRoute);
  if (!targetFile || !anchorsByFile.has(targetFile)) return;

  let decodedFragment = fragment;
  try {
    decodedFragment = decodeURIComponent(fragment);
  } catch {
    // Keep the raw fragment so the error still points to the authored value.
  }
  if (anchorsByFile.get(targetFile).has(decodedFragment)) return;

  errors.push(
    `${path.relative(REPO_ROOT, sourceFile)}:${lineNumberAt(contents, index)}: missing fragment target (${targetRoute}#${decodedFragment})`,
  );
}

for (const [source, destination] of redirects) {
  const url = new URL(destination, 'https://docs.voximplant.ai');
  const file = routeToFile.get(url.pathname);
  const legacy = url.searchParams.getAll('legacy-section');
  if (legacy.length > 1 || (legacy.length && !legacy[0])) errors.push(`fern/docs.yml: invalid legacy-section (${source} -> ${destination})`);
  for (const fragment of [url.hash.slice(1), ...legacy].filter(Boolean)) {
    if (file && anchorsByFile.has(file) && !anchorsByFile.get(file).has(decodeURIComponent(fragment))) errors.push(`fern/docs.yml: redirect fragment missing (${source} -> ${destination})`);
  }
}

for (const href of navigationFragmentLinks) {
  let url;
  try {
    url = new URL(href, 'https://docs.voximplant.ai');
  } catch {
    continue;
  }
  const targetFile = routeToFile.get(url.pathname);
  if (!targetFile || !anchorsByFile.has(targetFile)) continue;
  let fragment = url.hash.slice(1);
  try {
    fragment = decodeURIComponent(fragment);
  } catch {
    // Keep the raw fragment for the diagnostic.
  }
  if (!anchorsByFile.get(targetFile).has(fragment)) {
    errors.push(`fern/docs.yml: navigation link has no fragment target (${url.pathname}#${fragment})`);
  }
}

for (const [sourceFile, routes] of fileToRoutes) {
  if (!fs.existsSync(sourceFile) || !sourceFile.endsWith('.mdx')) continue;
  const contents = stripFencedCodeBlocks(readRoutedPageContents(sourceFile));
  const sourceRoute = [...routes][0];
  for (const match of contents.matchAll(/\]\(\s*\)|\bhref\s*=\s*["']\s*["']/g)) errors.push(`${path.relative(REPO_ROOT, sourceFile)}:${lineNumberAt(contents, match.index)}: empty link destination`);

  for (const match of contents.matchAll(/\]\(([^)\s]*?)#([^)\s]+)\)/g)) {
    checkFragment({
      sourceFile,
      sourceRoute,
      rawRoute: match[1],
      fragment: match[2],
      index: match.index,
      contents,
    });
  }

  for (const match of contents.matchAll(/\bhref=["']([^"'#]*?)#([^"']+)["']/g)) {
    checkFragment({
      sourceFile,
      sourceRoute,
      rawRoute: match[1],
      fragment: match[2],
      index: match.index,
      contents,
    });
  }
}

if (errors.length > 0) {
  console.error(`Documentation fragment validation failed with ${errors.length} issue(s):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(
  `Documentation fragment validation passed for ${anchorsByFile.size} routed MDX page(s) and ${routeToFile.size} route(s).`,
);
