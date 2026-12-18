#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { extraReportPaths } from './platforms/registry.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const configPath = path.join(root, 'fern/docs.yml');
const original = fs.readFileSync(configPath, 'utf8');
let content = original.replaceAll('\r\n', '\n');
const serialize = node => YAML.stringify(node, { lineWidth: 0, indent: 2 }).trimEnd().split('\n').map((line, index) => index === 0 ? `      - ${line}` : `        ${line}`).join('\n') + '\n\n';
function sectionAt(slug) {
  return [...content.matchAll(/^      - section:.*\n        slug: ([^\n]+)\n/gm)]
    .find(match => match[1].replaceAll('"', '').trim() === slug);
}
function replaceSection(slugs, navigation) {
  const matches = [...content.matchAll(/^      - section:.*\n        slug: ([^\n]+)\n/gm)];
  const found = matches.find(match => slugs.includes(match[1].replaceAll('"', '').trim()));
  if (!found) throw new Error(`Missing SDK navigation section ${slugs.join('/')}`);
  const rest = content.slice(found.index + found[0].length);
  const next = /^(?:      - section:|  - tab:)/m.exec(rest);
  if (!next) throw new Error(`Missing navigation boundary after ${slugs.join('/')}`);
  const end = found.index + found[0].length + next.index;
  content = content.slice(0, found.index) + serialize(navigation) + content.slice(end);
}
function insertBefore(slug, navigation) {
  const found = sectionAt(slug);
  if (!found) throw new Error(`Missing SDK insertion point ${slug}`);
  content = content.slice(0, found.index) + serialize(navigation) + content.slice(found.index);
}
function placeSection(navigation, placement) {
  const own = sectionAt(navigation.slug);
  if (own) replaceSection(placement.replaceSlugs, navigation);
  else insertBefore(placement.beforeSlug, navigation);
}
function collapseSDKSections(node) {
  if (node.section) node.collapsed = true;
  for (const child of node.contents || []) collapseSDKSections(child);
}

const readReport = name => JSON.parse(fs.readFileSync(path.join(root, 'scripts/sdk-reference', name), 'utf8'));
const changelogs = readReport('changelogs/report.json');
const sdkRedirects = [];
for (const [reportPath, slugs] of [
  ['voxdoc/reports/web.json', ['websdk5', 'websdk']],
  ['voxdoc/reports/android.json', ['androidsdk3']],
  ['docc/reports/ios.json', ['iossdk']],
]) {
  const report = readReport(reportPath);
  collapseSDKSections(report.navigation);
  const changelog = changelogs.navigation[report.navigation.slug];
  if (changelog) report.navigation.contents.push(changelog);
  sdkRedirects.push(...(report.redirects || []));
  replaceSection(slugs, report.navigation);
}
for (const reportPath of extraReportPaths) {
  const report = readReport(reportPath);
  if (!report.placement) throw new Error(`Registered SDK report is missing placement: ${reportPath}`);
  collapseSDKSections(report.navigation);
  const changelog = changelogs.navigation[report.navigation.slug];
  if (changelog) throw new Error(`Refusing to attach the shared changelog to ${report.navigation.slug}`);
  sdkRedirects.push(...(report.redirects || []));
  placeSection(report.navigation, report.placement);
}
for (const redirect of sdkRedirects) {
  if (redirect.source === '/api-reference/websdk' || redirect.source === '/api-reference/websdk/overview' || String(redirect.source).includes('*')) {
    throw new Error(`Registered SDK redirect must stay a point route and must not replace the Web v5 redirects: ${redirect.source}`);
  }
}
const redirects = [
  ['/api-reference/websdk', '/api-reference/websdk5/overview'],
  ['/api-reference/websdk/overview', '/api-reference/websdk5/overview'],
];
for (const [source, destination] of redirects.reverse()) {
  if (content.includes(`source: ${source}\n`)) continue;
  content = content.replace('redirects:\n', `redirects:\n  - source: ${source}\n    destination: ${destination}\n`);
}
const redirectStart = '  # BEGIN GENERATED SDK REDIRECTS\n';
const redirectEnd = '  # END GENERATED SDK REDIRECTS\n';
const currentRedirectStart = content.indexOf(redirectStart);
if (currentRedirectStart !== -1) {
  const currentRedirectEnd = content.indexOf(redirectEnd, currentRedirectStart + redirectStart.length);
  if (currentRedirectEnd === -1) throw new Error('Missing end of generated SDK redirects');
  content = content.slice(0, currentRedirectStart) + content.slice(currentRedirectEnd + redirectEnd.length);
}
if (sdkRedirects.length) {
  const yaml = YAML.stringify(sdkRedirects, { lineWidth: 0, indent: 2 }).trimEnd();
  const indented = yaml.split('\n').map(line => `  ${line}`).join('\n');
  content = content.replace('redirects:\n', `redirects:\n${redirectStart}${indented}\n${redirectEnd}`);
}
YAML.parse(content);
if (process.argv.includes('--check')) {
  if (content !== original.replaceAll('\r\n', '\n')) { console.error('SDK navigation is stale. Run npm run api-ref:sdk.'); process.exitCode = 1; }
  else console.log('SDK navigation matches generated manifests.');
} else fs.writeFileSync(configPath, content);
