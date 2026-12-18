#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { extraReportPaths } from './platforms/registry.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const reports = ['docc/reports/ios.json', 'voxdoc/reports/android.json', 'voxdoc/reports/web.json', 'changelogs/report.json', ...extraReportPaths].map(file => JSON.parse(fs.readFileSync(path.join(repo, 'scripts/sdk-reference', file), 'utf8')));
const config = YAML.parse(fs.readFileSync(path.join(repo, 'fern/docs.yml'), 'utf8'));
const routes = new Map();
const errors = [];
const stripCode = text => text.replace(/```[\s\S]*?```/g, '');
const explicitIds = text => [
  ...Array.from(text.matchAll(/\bid=["']([^"']+)["']/g), match => match[1]),
  ...Array.from(text.matchAll(/^#{1,6}[ \t]+[^\r\n]+[ \t]+\[#([^\s\]]+)\][ \t]*\r?$/gm), match => match[1]),
];
function join(parts) { return '/' + parts.filter(Boolean).join('/').replaceAll(/\/{2,}/g, '/'); }
function navigation(nodes, prefix) {
  for (const node of nodes || []) {
    if (node.section) {
      const slug = node.slug || node.section.replace(/([a-z])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const next = node['skip-slug'] ? prefix : [...prefix, slug];
      if (node.path) add(join(next), node.path);
      navigation(node.contents, next);
    } else if (node.page) {
      const parts = node.path.replace(/^docs\/pages\//, '').replace(/\.mdx$/, '').split('/');
      const inferred = parts.at(-1) === 'index' ? parts.at(-2) : parts.at(-1);
      if (node.slug) add(join([...prefix, node.slug]), node.path);
      else if (node.path.endsWith('/index.mdx') && node.page === 'Overview') { add(join(prefix), node.path); add(join([...prefix, 'overview']), node.path); }
      else add(join([...prefix, inferred]), node.path);
    }
  }
}
let checkCollision = false;
function add(route, docPath) {
  if (checkCollision && routes.has(route) && routes.get(route) !== docPath) errors.push(`Route collision: ${route}`);
  routes.set(route, docPath);
}
for (const tab of config.navigation || []) {
  checkCollision = tab.tab === 'api-reference';
  navigation(tab.layout, [config.tabs[tab.tab]?.slug || tab.tab]);
}
const contents = new Map();
function readRoute(route) {
  const relative = routes.get(route);
  if (!relative) return null;
  const file = path.join(repo, 'fern', relative);
  if (!contents.has(file)) {
    if (!fs.existsSync(file)) { errors.push(`Missing published file: ${relative}`); contents.set(file, ''); }
    else contents.set(file, fs.readFileSync(file, 'utf8'));
  }
  return contents.get(file);
}
function hasAnchor(text, anchor) {
  // Authored guides can use Fern's IDs for plain Markdown headings.
  const prose = stripCode(text);
  if (explicitIds(prose).includes(anchor)) return true;
  return [...prose.matchAll(/^#{2,6}[ \t]+([a-z0-9 -]+)\r?$/gim)]
    .some(match => match[1].trim().toLowerCase().replaceAll(' ', '-') === anchor);
}
let symbolCount = 0;
let edgeCount = 0;
for (const report of reports) {
  if (report.edges.some(edge => edge.status === 'unresolved')) errors.push(`${report.platform}: unresolved source references`);
  for (const page of report.pages || []) if (routes.get(page.route) !== page.path.replace(/^fern\//, '')) errors.push(`Generated page omitted from navigation: ${page.route}`);
  for (const symbol of report.symbols) {
    symbolCount++;
    const [route, anchor] = symbol.url.split('#');
    const text = readRoute(route);
    if (text === null) { errors.push(`Unpublished symbol route: ${symbol.id} -> ${route}`); continue; }
    if (anchor) {
      const matches = explicitIds(stripCode(text)).filter(id => id === anchor);
      if (matches.length !== 1) errors.push(`Symbol anchor must occur once: ${symbol.id} -> ${symbol.url} (${matches.length})`);
    }
  }
  for (const edge of report.edges) {
    edgeCount++;
    if (edge.status !== 'resolved') continue;
    const [route, anchor] = edge.url.split('#');
    const text = readRoute(route);
    if (text === null) errors.push(`Resolved edge points outside published navigation: ${edge.target} -> ${edge.url}`);
    else if (anchor && !hasAnchor(text, anchor)) errors.push(`Resolved edge points to missing anchor: ${edge.url}`);
    const source = report.symbols.find(symbol => symbol.id === edge.from);
    if (source) {
      const sourceText = readRoute(source.url.split('#')[0]);
      if (sourceText && !sourceText.includes(`](${edge.url})`) && !sourceText.includes(`href="${edge.url}"`)) errors.push(`Resolved source edge is not emitted: ${edge.from} -> ${edge.url}`);
    }
  }
}
for (const [file, text] of contents) {
  const stripped = stripCode(text);
  const anchors = new Map();
  for (const id of explicitIds(stripped)) anchors.set(id, (anchors.get(id) || 0) + 1);
  for (const [anchor, count] of anchors) if (count > 1) errors.push(`Duplicate anchor ${anchor} in ${path.relative(repo, file)}`);
  if (/\]\(doc:\/\//.test(stripped)) errors.push(`Unresolved DocC href in ${path.relative(repo, file)}`);
}
const uniqueErrors = [...new Set(errors)];
if (uniqueErrors.length) { console.error(uniqueErrors.join('\n')); process.exitCode = 1; }
else console.log(JSON.stringify({ publishedSDKFiles: contents.size, symbols: symbolCount, originalEdges: edgeCount, errors: 0 }));
