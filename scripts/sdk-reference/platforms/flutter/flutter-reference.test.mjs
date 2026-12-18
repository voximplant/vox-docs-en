import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '@mdx-js/mdx';
import { generateVoxdoc } from '../../voxdoc/generate.mjs';
import { renderPage } from '../../voxdoc/render.mjs';
import { prepareTree } from './platform.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const result = generateVoxdoc({ platform: 'flutter' });
const snapshot = JSON.parse(fs.readFileSync(path.join(here, 'input.json'), 'utf8'));

function page(url) {
  const relative = `${url.replace('/api-reference/fluttersdk/', '')}.mdx`;
  const text = result.pages.get(relative);
  assert.ok(text, relative);
  return text;
}

function anchorCount(text, anchor) {
  const ids = [
    ...text.matchAll(/\bid=["']([^"']+)["']/g),
    ...text.matchAll(/^#{1,6}[ \t]+[^\r\n]+[ \t]+\[#([^\s\]]+)\][ \t]*$/gm),
  ].map(match => match[1]);
  return ids.filter(id => id === anchor).length;
}

function rawLinkCount(value) {
  if (Array.isArray(value)) return value.reduce((count, item) => count + rawLinkCount(item), 0);
  if (value && typeof value === 'object') return Object.values(value).reduce((count, item) => count + rawLinkCount(item), 0);
  return typeof value === 'string' ? [...value.matchAll(/\]\(/g)].length : 0;
}

test('the published 3.17.0 snapshot is the only Flutter source', () => {
  assert.equal(result.provenance.sha256, '632eafbacb796b4f5431ab2cc91cd011a6c6a3ff7cfa99caef82d93330c5fbe4');
  assert.equal(result.provenance.version, '3.17.0');
  assert.equal(result.provenance.revision, '3.17.0');
  assert.match(result.provenance.note, /Flutter SDK 3\.17\.0/);
  assert.match(result.provenance.note, /3\.18\.0 source tree was not used/);
  assert.equal(result.provenance.sourcePath, 'https://voximplant.com/api/v2/getDoc?fqdn=references.fluttersdk');
  assert.equal(result.stats.unresolved, 0);
  assert.equal(result.edges.length, rawLinkCount(prepareTree(snapshot)));
  assert.equal(result.stats.rawReferenceEdges, result.edges.length);
  assert.deepEqual(result.coverage.missingSourceIdentifiers, []);
  for (const text of result.pages.values()) assert.doesNotMatch(text, /3\.18\.0/);
});

test('routes preserve fluttersdk groups and client/viclient', () => {
  const client = result.symbols.find(symbol => symbol.id === 'references.fluttersdk.client.viclient');
  assert.equal(client.url, '/api-reference/fluttersdk/client/viclient');
  assert.ok(client.aliases.includes('/docs/references/fluttersdk/client/viclient'));
  const sections = result.navigation.contents.filter(item => item.section).map(item => [item.section, item.slug, item.icon]);
  assert.deepEqual(sections.slice(0, 4), [
    ['Call', 'call', 'fa-duotone fa-phone'],
    ['Client', 'client', 'fa-duotone fa-cube'],
    ['Hardware', 'hardware', 'fa-duotone fa-microphone'],
    ['Messaging', 'messaging', 'fa-duotone fa-messages'],
  ]);
  const rootPages = result.navigation.contents.filter(item => item.page).map(item => item.page);
  assert.deepEqual(rootPages, ['Overview', 'VIAudioFileError', 'VICallError', 'VIClientError', 'VIException', 'VILoggerError', 'VILogListener', 'VIMessagingError', 'Voximplant', 'Changelog']);
  assert.equal(result.navigation.slug, 'fluttersdk');
  assert.equal(result.navigation.section, 'Flutter SDK 3.17.0');
  const icon = pageName => result.navigation.contents.find(item => item.page === pageName)?.icon;
  assert.equal(icon('Overview'), 'fa-duotone fa-list-check');
  assert.equal(icon('Changelog'), 'fa-duotone fa-list-timeline');
  assert.match(icon('VILogListener'), /sdk-icons\/typedef\.svg$/);
  assert.match(icon('Voximplant'), /sdk-icons\/class\.svg$/);
  assert.match(icon('VIAudioFileError'), /sdk-icons\/class\.svg$/);
});

test('published anchors and Dart signatures survive on representative pages', () => {
  const client = page('/api-reference/fluttersdk/client/viclient');
  assert.match(client, /sdk-reference-signature sdk-reference-typed/);
  assert.equal(anchorCount(client, 'connect'), 1);
  assert.match(client, /<span className="sdk-reference-token-type">Future&lt;void&gt;<\/span>&#160;connect\(&#123;<br \/>/);
  assert.match(client, /sdk-reference-token-keyword">required</);
  assert.match(client, /connectivityCheck&#160;=&#160;false/);
  assert.doesNotMatch(client, /\bRequired\b/);
  assert.match(client, /call\(<span className="sdk-reference-token-type">String<\/span>&#160;number,&#160;&#123;<span className="sdk-reference-token-type">\[VICallSettings\]\([^)]+\)\?<\/span>&#160;settings&#125;\)/);
  assert.match(client, /sdk-reference-tag-optional">Optional/);
  const call = page('/api-reference/fluttersdk/call/vicall');
  assert.match(call, /decline\(&#91;<span className="sdk-reference-token-type">Map&lt;String, String&gt;\?<\/span>&#160;headers&#93;\)/);
  assert.match(call, /hold\(<span className="sdk-reference-token-type">bool<\/span>&#160;enable\)/);
  assert.match(call, /sdk-reference-tag-optional">Optional/);
  const node = page('/api-reference/fluttersdk/client/vinode');
  assert.equal(anchorCount(node, 'node12'), 1);
  assert.equal(anchorCount(node, 'Node12'), 1);
  assert.ok(node.indexOf('[#node12]') < node.indexOf('[#node13]'));
  const voximplant = page('/api-reference/fluttersdk/voximplant');
  assert.equal(anchorCount(voximplant, 'audiodevicemanager'), 1);
  assert.equal(anchorCount(voximplant, 'audioDeviceManager'), 1);
  const listener = page('/api-reference/fluttersdk/viloglistener');
  assert.match(listener, /sdk-reference-token-keyword">typedef<\/span>&#160;VILogListener&#160;=&#160;<span className="sdk-reference-token-type">void<\/span>&#160;<span className="sdk-reference-token-keyword">Function<\/span>\(/);
  const audio = page('/api-reference/fluttersdk/hardware/viaudiofile');
  assert.match(audio, /VIAudioFile\.file\(<span className="sdk-reference-token-type">String\?<\/span>&#160;name,&#160;<span className="sdk-reference-token-type">String\?<\/span>&#160;type,/);
  assert.equal(anchorCount(audio, 'file'), 1);
  assert.equal(anchorCount(audio, 'network'), 1);
});

test('static is a pill only when the signature does not already show it', () => {
  const client = page('/api-reference/fluttersdk/client/viclient');
  const connect = client.slice(client.indexOf('### connect [#connect]'), client.indexOf('### disconnect [#disconnect]'));
  assert.match(connect, /Future&lt;void&gt;<\/span>&#160;connect\(/);
  assert.doesNotMatch(connect, /sdk-reference-tag-static|\*\*Static\.\*\*/);
  const errors = page('/api-reference/fluttersdk/viclienterror');
  const frozen = errors.slice(errors.indexOf('[#error_account_frozen]'), errors.indexOf('[#error_connection_failed]'));
  assert.match(frozen, /sdk-reference-token-keyword">static<\/span>&#160;<span className="sdk-reference-token-keyword">const</);
  assert.doesNotMatch(frozen, /sdk-reference-tag-static|\*\*Static\.\*\*/);
  assert.doesNotMatch(errors, /\*\*Static\.\*\*/);
  const audio = page('/api-reference/fluttersdk/hardware/viaudiodevice');
  assert.equal(anchorCount(audio, 'Bluetooth'), 1);
  assert.equal(anchorCount(audio, 'bluetooth'), 1);
  const bluetooth = audio.slice(audio.indexOf('id="Bluetooth"'), audio.indexOf('id="Earpiece"'));
  assert.match(bluetooth, /### Bluetooth \[#bluetooth\]\n\n<div className="sdk-reference-member-actions">\n\n<span className="sdk-reference-tags"><span className="sdk-reference-tag sdk-reference-tag-static">Static<\/span><\/span>\n<a className="sdk-reference-permalink" href="#bluetooth"/);
  assert.doesNotMatch(bluetooth, /\*\*Static\.\*\*/);
  assert.doesNotMatch(bluetooth, /### Bluetooth \[#bluetooth\][^\n]*Static/);
  const bare = renderPage({
    raw: { kind: 'class', title: 'Solo', description: 'A page.', attributes: { static: true } },
    children: [],
  }, { config: { language: 'dart', title: 'Flutter SDK 3.17.0' }, overloadGroups: [] });
  assert.match(bare, /\*\*Static\.\*\*/);
  assert.doesNotMatch(bare, /sdk-reference-page-tags|sdk-reference-tag-static/);
  const hosted = renderPage({
    raw: { kind: 'class', title: 'Solo', description: 'A page.', attributes: { static: true, deprecated: 'retired' } },
    children: [],
  }, { config: { language: 'swift', title: 'iOS SDK v2' }, overloadGroups: [] });
  assert.match(hosted, /sdk-reference-page-tags">[\s\S]*sdk-reference-tag-static">Static</);
  assert.doesNotMatch(hosted, /\*\*Static\.\*\*/);
});

test('the changelog keeps published version headings and does not invent dates', () => {
  const changelog = result.pages.get('changelog.mdx');
  const headings = snapshot.children.find(child => child.kind === 'changelog').content.slice(1).map(release => release.content[0].text.trim());
  assert.ok(headings.includes('3.17.0'));
  assert.ok(headings.includes('3.6.0:'));
  assert.ok(headings.every(heading => /^\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?(?::)?$/.test(heading)));
  assert.ok(headings.every(heading => !/\(/.test(heading)));
  for (const heading of headings) {
    const version = /^(\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?)/.exec(heading)[1];
    assert.match(changelog, new RegExp(`^## ${heading.replaceAll('.', '\\.')}$`, 'm'));
    assert.equal(anchorCount(changelog, `release-${version.replaceAll('.', '-')}`), 1);
  }
  assert.doesNotMatch(changelog, /^## \d+\.\d+\.\d+ \(/m);
});

test('every Flutter page compiles and its canonical anchor occurs once', async () => {
  let anchors = 0;
  for (const [file, text] of result.pages) {
    const ids = new Map();
    for (const match of text.matchAll(/\bid=["']([^"']+)["']|^#{1,6}[ \t]+[^\r\n]+[ \t]+\[#([^\s\]]+)\][ \t]*$/gm)) {
      const id = match[1] || match[2];
      ids.set(id, (ids.get(id) || 0) + 1);
      anchors += 1;
    }
    for (const [id, count] of ids) assert.equal(count, 1, `${file}#${id}`);
    await compile(text);
  }
  assert.ok(anchors > result.pages.size);
  const connect = result.symbols.find(symbol => symbol.id === 'references.fluttersdk.client.viclient.connect');
  assert.equal(connect.url, '/api-reference/fluttersdk/client/viclient#connect');
  const reconnecting = result.symbols.find(symbol => symbol.id === 'references.fluttersdk.call.vicallreconnecting');
  assert.equal(reconnecting.url, '/api-reference/fluttersdk/call/vicallreconnecting');
  assert.ok(reconnecting.aliases.includes('/docs/references/fluttersdk/call/vicallreconnecting#vicallreconnecting'));
});
