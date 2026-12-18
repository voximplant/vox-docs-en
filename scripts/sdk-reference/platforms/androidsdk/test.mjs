import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { compile } from '@mdx-js/mdx';
import { buildAndroidsdkModel, classifyTypePair, selectType } from './normalize.mjs';
import { isAndroidV2Target, rewriteGuide } from './guides.mjs';
import { platform } from './platform.mjs';
import { generateVoxdoc } from '../../voxdoc/generate.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const raw = fs.readFileSync(path.join(here, 'input/references.androidsdk.json'), 'utf8');
const result = generateVoxdoc({ platform: 'androidsdk' });

test('type selection keeps Java and does not invent requiredness', () => {
  const selected = selectType({ java: 'String', kotlin: 'String?' });
  assert.equal(selected.language, 'java');
  assert.equal(selected.text, 'String');
  assert.equal(selected.relation, 'kotlin-nullable');
  assert.equal(classifyTypePair('boolean', 'Boolean'), 'boxed-primitive');
  assert.equal(classifyTypePair('void', 'Unit'), 'void-unit');
  assert.equal(classifyTypePair('int', 'Int!'), 'boxed-primitive');
  assert.equal('optional' in selected, false);
});

test('published snapshot keeps raw Java and Kotlin', () => {
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(here, 'input/references.androidsdk.json'))).digest('hex'), platform.sha256);
  assert.match(raw, /"java":/);
  assert.match(raw, /"kotlin":/);
  assert.equal(raw.includes('"optional"'), false);
  assert.equal(result.provenance.version, '2.46.0');
  assert.equal(result.stats.unresolved, 0);
  assert.equal(result.separateFrom, 'androidsdk3');
  assert.equal(result.languageDecision.rendered, 'java');
  assert.equal(result.languageDecision.languageTabs, false);
});

test('guide rewrite stays on Android v2', () => {
  assert.equal(isAndroidV2Target('/docs/references/androidsdk/call/icall'), true);
  assert.equal(isAndroidV2Target('/docs/references/androidsdk3/android/sdk/calls/call'), false);
  assert.equal(isAndroidV2Target('https://voximplant.com/docs/references/androidsdk3/call'), false);
  const sample = '[v3](/api-reference/androidsdk3/android/sdk/calls/call) and [v2](https://voximplant.com/docs/references/androidsdk/call/icall#answer)';
  const rewritten = rewriteGuide(sample, () => ({ ok: true, url: '/api-reference/androidsdk/call/icall#answer' }));
  assert.match(rewritten.text, /\/api-reference\/androidsdk3\/android\/sdk\/calls\/call/);
  assert.match(rewritten.text, /\/api-reference\/androidsdk\/call\/icall#answer/);
  assert.equal(rewritten.text.includes('/wrong'), false);
});

test('Android v2 model preserves overload suffixes, NODE_1, and Messaging', () => {
  const model = buildAndroidsdkModel(JSON.parse(raw));
  const node = model.records.find(record => record.fqdn === 'references.androidsdk.client.node.node_1');
  assert.equal(node.kind, 'const');
  assert.equal(node.anchor, 'node_1');
  const nodePage = model.records.find(record => record.fqdn === 'references.androidsdk.client.node');
  const anchors = nodePage.children.map(child => child.anchor);
  assert.ok(anchors.indexOf('node_1') < anchors.indexOf('node_10'));
  assert.ok(anchors.indexOf('node_10') < anchors.indexOf('node_2'));
  const camera = model.records.find(record => record.fqdn === 'references.androidsdk.hardware.icameramanager');
  assert.deepEqual(camera.children.filter(child => child.title === 'setCamera').map(child => child.anchor), [
    'setcamera', 'setcamera_2', 'setcamera_3', 'setcamera_4',
  ]);
  const audio = model.records.filter(record => record.fqdn.startsWith('references.androidsdk.voximplant.createaudiofile'));
  assert.deepEqual(audio.map(record => record.anchor), ['createaudiofile', 'createaudiofile_2', 'createaudiofile_3']);
  assert.equal(model.records.some(record => record.fqdn === 'references.androidsdk.messaging' && record.kind === 'ref_folder'), true);
  const overload = model.symbols.find(symbol => symbol.id === 'references.androidsdk.hardware.icameramanager.setcamera_2');
  assert.equal(overload.aliases.includes('/docs/references/androidsdk/hardware/icameramanager#setcamera'), false);
  assert.equal(overload.aliases.includes('/docs/references/androidsdk/hardware/icameramanager#setcamera_2'), true);
  const nullable = model.typeSemantics.find(item => item.fqdn === 'references.androidsdk.call.callsettings.customdata');
  assert.equal(nullable.relation, 'kotlin-nullable');
  assert.equal(nullable.java, 'String');
  assert.equal(nullable.kotlin, 'String?');
  assert.equal(model.relationCounts.divergent > 0, true);
});

test('generated pages use Java signatures, reviewed pills, and published anchors', async () => {
  assert.equal(result.stats.unresolved, 0);
  const settings = result.pages.get('call/callsettings.mdx');
  assert.match(settings, /sdk-reference-signature sdk-reference-typed/);
  assert.match(settings, /String&#160;customData|token-type">String<\/span>&#160;/);
  assert.equal(settings.includes('String?'), false);
  assert.equal(settings.includes('>Required<'), false);
  assert.equal(settings.includes('>Optional<'), false);
  assert.match(settings, /sdk-reference-tag-since">Since /);
  assert.doesNotMatch(settings, /\*\*Since:\*\*/);
  const node = result.pages.get('client/node.mdx');
  assert.ok(node.indexOf('[#node_1]') < node.indexOf('[#node_10]'));
  assert.ok(node.indexOf('[#node_10]') < node.indexOf('[#node_2]'));
  const camera = result.pages.get('hardware/icameramanager.mdx');
  assert.ok(camera.indexOf('[#setcamera]') < camera.indexOf('[#setcamera_2]'));
  assert.ok(camera.indexOf('[#setcamera_2]') < camera.indexOf('[#setcamera_3]'));
  assert.ok(camera.indexOf('[#setcamera_3]') < camera.indexOf('[#setcamera_4]'));
  const overload = result.symbols.find(symbol => symbol.id === 'references.androidsdk.hardware.icameramanager.setcamera_2');
  assert.equal(overload.url, '/api-reference/androidsdk/hardware/icameramanager#setcamera_2');
  const flags = result.pages.get('call/videoflags.mdx');
  assert.match(flags, /\[#ctor\]/);
  assert.match(flags, /\[#ctor_2\]/);
  assert.match(flags, /token-keyword">boolean<\/span>&#160;/);
  const client = result.pages.get('voximplant.mdx');
  assert.match(client, /sdk-reference-token-keyword">static</);
  assert.match(client, /\[#createaudiofile_2\]/);
  assert.match(client, /\[#createaudiofile_3\]/);
  const changelog = result.pages.get('changelog.mdx');
  assert.match(changelog, /id="release-2-46-0" \/>\n\n## 2\.46\.0\n/);
  assert.match(changelog, /id="release-2-37-0-beta" \/>\n\n## 2\.37\.0-beta\n/);
  assert.equal(overload.id, 'references.androidsdk.hardware.icameramanager.setcamera_2');
  assert.doesNotMatch(changelog, /^## 2\.46\.0 \(/m);
  assert.match(changelog, /^## 2\.37\.0-beta$/m);
  assert.match(changelog, /^## 2\.17\.0\.1 \(Experimental\)$/m);
  assert.match(changelog, /\]\(\/sdk\/android\/getting-started#connect-and-log-in\)/);
  assert.match(changelog, /#getframeheight/);
  assert.match(changelog, /#getframewidth/);
  assert.equal(changelog.includes('#enableideoadaptation'), false);
  assert.equal([...result.pages.values()].some(page => page.includes('<Tabs') || page.includes('<CodeGroup')), false);
  assert.equal(result.navigation.slug, 'androidsdk');
  assert.equal(result.navigation.icon, undefined);
  const messaging = result.navigation.contents.find(item => item.slug === 'messaging');
  assert.equal(messaging.icon, 'fa-duotone fa-messages');
  const config = messaging.contents.find(item => item.section === 'ConversationConfig');
  assert.equal(config.path.endsWith('conversationconfig.mdx'), true);
  assert.equal(config.icon, './docs/assets/sdk-icons/class.svg');
  assert.equal(config.contents.some(item => item.slug === 'conversationconfigbuilder'), true);
  const voximplant = result.navigation.contents.find(item => item.page === 'Voximplant');
  assert.equal(voximplant.icon, './docs/assets/sdk-icons/class.svg');
  assert.equal(result.placement.replaceSlugs.includes('androidsdk3'), false);
  const divergent = result.typeSemantics.find(item => item.relation === 'divergent');
  assert.ok(divergent);
  assert.notEqual(divergent.java, divergent.kotlin);
  for (const [file, source] of result.pages) {
    await assert.doesNotReject(async () => compile({ value: source, path: file }), file);
  }
});
