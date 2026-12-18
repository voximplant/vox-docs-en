import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { compile } from '@mdx-js/mdx';
import { generateVoxdoc } from '../../voxdoc/generate.mjs';
import { collectNavigationRoutes } from '../../voxdoc/navigation.mjs';
import { platform } from './platform.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../../..');
const result = generateVoxdoc({ platform: 'reactnative' });
const routes = collectNavigationRoutes([result.navigation], ['api-reference']);
const page = file => result.pages.get(file);
const joined = [...result.pages.values()].join('\n');

test('public React Native snapshot is the raw 1.45.0 getDoc document', () => {
  const bytes = fs.readFileSync(path.join(here, 'input.json'));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), platform.sha256);
  const document = JSON.parse(bytes.toString('utf8'));
  assert.equal(document.kind, 'root');
  assert.equal(document.fqdn, 'references.reactnative');
  assert.equal(document.status, 'publish');
  const changelog = document.children.find(child => child.kind === 'changelog');
  assert.equal(changelog.content[1].content[0].text, '1.45.0');
  assert.equal(result.provenance.version, '1.45.0');
  assert.equal(result.provenance.publicTag, 'v1.45.0');
  assert.equal(result.provenance.revision, '639b58df600cb19290c455f06298f8c8128cc9ce');
  assert.equal(result.provenance.sha256, platform.sha256);
  assert.equal(result.provenance.input, platform.snapshot);
  assert.equal(result.stats.unresolved, 0);
  assert.equal(result.coverage.missingSourceIdentifiers.length, 0);
  assert.equal(JSON.stringify(result).includes('2026-06-09'), false);
});

test('React Native keeps the placeholder route, client page, and independent changelog', () => {
  assert.equal(result.navigation.slug, 'reactnative');
  assert.equal(result.navigation.section, 'React Native SDK v1');
  assert.equal(result.navigation.icon, undefined);
  assert.equal(result.navigation.path, undefined);
  const overviewNav = result.navigation.contents.find(node => node.page === 'Overview');
  assert.equal(overviewNav.slug, 'overview');
  assert.equal(overviewNav.path, 'docs/pages/api-reference/reactnative/overview.mdx');
  assert.equal(routes.get('/api-reference/reactnative/overview'), overviewNav.path);
  assert.equal(routes.has('/api-reference/reactnative'), false);
  assert.equal(routes.get('/api-reference/reactnative/voximplant/client'), 'docs/pages/api-reference/reactnative/voximplant/client.mdx');
  assert.equal(routes.get('/api-reference/reactnative/changelog'), 'docs/pages/api-reference/reactnative/changelog.mdx');
  assert.equal(JSON.stringify(result.navigation).includes('reactnative-v2'), false);
  assert.equal(JSON.stringify(result.navigation).includes('sdk-changelogs'), false);
  assert.deepEqual(result.placement.replaceSlugs, ['reactnative']);
  assert.equal(result.placement.beforeSlug, 'fluttersdk');
  const overview = page('overview.mdx');
  assert.doesNotMatch(overview, /getting-started\/platform\/web/);
  assert.doesNotMatch(overview, /web-sdk-migration/);
  assert.doesNotMatch(overview, /Quickstart/);
  assert.match(overview, /title: "React Native SDK v1"/);
  assert.match(overview, /\[Changelog\]\(\/api-reference\/reactnative\/changelog\)/);
  const changelog = page('changelog.mdx');
  const headings = [...changelog.matchAll(/^## (.+)$/gm)].map(match => match[1]);
  assert.equal(headings.length, 56);
  assert.equal(headings[0], '1.45.0');
  assert.equal(headings.at(-1), '0.2.1');
  assert.equal(headings.includes('1.39.0'), false);
  assert.match(changelog, /<a className="sdk-reference-anchor" id="release-1-45-0" \/>\n\n## 1\.45\.0\n/);
  assert.match(changelog, /id="release-1-40-0" \/>\n\n## 1\.40\.0\n/);
  assert.match(changelog, /id="release-1-40-0-beta" \/>\n\n## 1\.40\.0-beta\n/);
  assert.match(changelog, /id="release-0-2-1" \/>\n\n## 0\.2\.1\n/);
  assert.doesNotMatch(changelog, /2026-06-09|\(\d{4}-\d{2}-\d{2}\)/);
  assert.match(changelog, /\[ConnectionNode\.NODE_13\]\(\/api-reference\/reactnative\/voximplant\/connectionnode#node_13\)/);
  const docs = fs.readFileSync(path.join(repo, 'fern/docs.yml'), 'utf8').replaceAll('\r\n', '\n');
  const section = docs.slice(docs.indexOf('      - section: React Native SDK v1\n'));
  const boundary = section.slice(1).search(/\n(?:      - section:|  - tab:|redirects:)/);
  const block = boundary < 0 ? section : section.slice(0, boundary + 1);
  assert.doesNotMatch(block, /^        path:/m);
  assert.match(block, /^          - page: Overview\n            path: docs\/pages\/api-reference\/reactnative\/overview\.mdx\n            slug: overview$/m);
  assert.match(block, /path: docs\/pages\/api-reference\/reactnative\/voximplant\/client\.mdx/);
  assert.match(docs, /slug: reactnative-v2\n/);
  assert.equal(docs.includes('api-reference/sdk-changelogs/reactnative'), false);
});

test('events stay pages, payloads keep anchors, and both AudioFile routes remain', () => {
  const events = page('voximplant/calleventtypes.mdx');
  assert.match(events, /sdk-reference-token-keyword">events/);
  assert.doesNotMatch(events, /sdk-reference-token-keyword">class/);
  assert.match(events, /### Connected \[#connected\]/);
  const clientEvents = page('voximplant/clienteventtypes.mdx');
  assert.match(clientEvents, /### AuthResult \[#authresult\]/);
  assert.equal(clientEvents.match(/id="authresult-parameter-name"/g).length, 1);
  const client = page('voximplant/client.mdx');
  assert.match(client, /### connect \[#connect\]/);
  assert.match(client, /### login \[#login\]/);
  const audio = result.symbols.filter(symbol => symbol.kind === 'class' && symbol.title === 'AudioFile');
  assert.deepEqual(audio.map(symbol => symbol.url).sort(), [
    '/api-reference/reactnative/voximplant/audiofile',
    '/api-reference/reactnative/voximplant/hardware/audiofile',
  ]);
  const getInstance = result.symbols.find(symbol => symbol.id === 'references.reactnative.voximplant.getinstance');
  assert.ok(getInstance.aliases.includes('/docs/references/reactnative/voximplant#getinstance'));
  const resolved = result.edges.find(edge => edge.target === '/docs/references/reactnative/voximplant#getinstance');
  assert.equal(resolved.status, 'resolved');
  assert.equal(resolved.url, '/api-reference/reactnative/voximplant/getinstance');
});

test('mobile limits and TypeScript optional labels come from the artifact', async () => {
  assert.equal(joined.match(/sdk-reference-tag-platform">Android/g).length, 16);
  assert.equal(joined.match(/sdk-reference-tag-platform">iOS/g).length, 15);
  assert.match(page('voximplant/hardware/cameraeventtypes.mdx'), /sdk-reference-tag-platform">Android/);
  assert.match(page('voximplant/hardware/audiodevicemanager.mdx'), /sdk-reference-tag-platform">iOS/);
  assert.doesNotMatch(joined, /API level|Available on Android \d|Available on iOS \d/);
  const client = page('voximplant/client.mdx');
  const instance = page('voximplant/getinstance.mdx');
  assert.match(instance, /clientConfig<\/span><span className="sdk-reference-token-punctuation">\?<\/span>/);
  assert.match(instance, /sdk-reference-tag-optional">Optional/);
  assert.doesNotMatch(client, /login<\/span><span className="sdk-reference-token-punctuation">\?<\/span>/);
  assert.doesNotMatch(joined, /sdk-reference-tag-required">Required/);
  for (const [file, source] of result.pages) {
    await assert.doesNotReject(async () => compile({ value: source, path: file }), file);
  }
});
