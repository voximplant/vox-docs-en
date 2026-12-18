import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compile } from '@mdx-js/mdx';
import { generateVoxdoc } from '../../voxdoc/generate.mjs';
import { platform, removedLinkTargets } from './platform.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../../..');
const result = generateVoxdoc({ platform: 'iossdk2' });
const page = file => result.pages.get(file);

test('published snapshot is iOS SDK 2.60.0 and keeps Messaging', () => {
  const bytes = fs.readFileSync(path.join(here, 'input.json'));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), platform.sha256);
  assert.equal(result.provenance.version, '2.60.0');
  assert.equal(result.provenance.sha256, platform.sha256);
  assert.equal(result.provenance.repository, platform.repository);
  assert.equal(result.stats.unresolved, 0);
  assert.equal(result.coverage.missingSourceIdentifiers.length, 0);
  assert.equal(result.navigation.slug, 'iossdk2');
  assert.equal(result.placement.beforeSlug, 'reactnative');
  assert.deepEqual(result.placement.replaceSlugs, ['iossdk2']);
  assert.ok(page('messaging/overview.mdx'));
  assert.match(page('messaging/vimessenger.mdx'), /title: "VIMessenger"/);
  assert.equal(result.navigation.contents.at(-1).page, 'Changelog');
  assert.equal(result.navigation.contents.at(-1).icon, 'fa-duotone fa-list-timeline');
});

test('Swift signatures keep labels, and a missing Swift method stays Objective-C', () => {
  const client = page('client/viclient.mdx');
  assert.match(client, /func<\/span>&#160;login\(withUser&#160;user:/);
  assert.match(client, /\[#loginwithuserpasswordsuccessfailure\]/);
  assert.doesNotMatch(client, /Read-only/);
  const audio = page('hardware/viaudiodevice.mdx');
  assert.match(audio, /\+ \(<span className="sdk-reference-token-type">instancetype<\/span>\)deviceWithType:/);
  assert.doesNotMatch(audio, /func device/);
  const participant = page('messaging/viconversationparticipant.mdx');
  assert.match(participant, /forIMUserId:/);
  assert.doesNotMatch(participant, /func forIMUserId/);
  const conversation = page('messaging/viconversation.mdx');
  assert.match(conversation, /typing:/);
  assert.doesNotMatch(conversation, /func typing/);
  assert.match(conversation, /\[VIMessengerDelegate messenger:didReceiveTypingNotification:\]\(\/api-reference\/iossdk2\/messaging\/vimessengerdelegate#messengerdidreceivetypingnotification\)/);
});

test('static stays in the signature or moves beside the copy link', () => {
  const audio = page('hardware/viaudiodevice.mdx');
  const factory = audio.slice(audio.indexOf('[#devicewithtype]'), audio.indexOf('[#initwithtype]'));
  assert.match(factory, /\+ \(<span className="sdk-reference-token-type">instancetype<\/span>\)deviceWithType:/);
  assert.match(factory, /sdk-reference-member-actions">\n\n<span className="sdk-reference-tags"><span className="sdk-reference-tag sdk-reference-tag-static">Static<\/span><\/span>\n<a className="sdk-reference-permalink" href="#devicewithtype"/);
  assert.doesNotMatch(factory, /\*\*Static\.\*\*/);
  const init = audio.slice(audio.indexOf('[#initwithtype]'));
  assert.doesNotMatch(init, /sdk-reference-tag-static|\*\*Static\.\*\*/);
  const client = page('client/viclient.mdx');
  const version = client.slice(client.indexOf('[#clientversion]'), client.indexOf('[#connectto]'));
  assert.match(version, /sdk-reference-token-keyword">static<\/span>&#160;<span className="sdk-reference-token-keyword">func</);
  assert.doesNotMatch(version, /sdk-reference-tag-static|\*\*Static\.\*\*/);
  const connect = client.slice(client.indexOf('[#connectto]'), client.indexOf('[#connecttoconnectivitycheckgateways]'));
  assert.doesNotMatch(connect, /sdk-reference-tag-static|\*\*Static\.\*\*/);
});

test('public fqdn tails are the member anchors', () => {
  const call = page('call/vicall.mdx');
  assert.match(call, /### isVideoEnabled \[#videoenabled\]/);
  assert.match(call, /### callKitUUID \[#callkituuid\]/);
  const symbol = result.symbols.find(item => item.id === 'references.iossdk.call.vicall.videoenabled');
  assert.equal(symbol.url, '/api-reference/iossdk2/call/vicall#videoenabled');
  assert.ok(symbol.aliases.includes('/docs/references/iossdk/call/vicall#videoenabled'));
  assert.ok(symbol.aliases.includes('/docs/references/iossdk/call/vicall#isvideoenabled'));
});

test('protocol optional members are pills and parameter nullability stays in the type', () => {
  const delegate = page('call/vicalldelegate.mdx');
  assert.match(delegate, /sdk-reference-tag-optional">Optional/);
  const client = page('client/viclient.mdx');
  const login = client.slice(client.indexOf('[#loginwithuserpasswordsuccessfailure]'), client.indexOf('[#loginwithusertokensuccessfailure]'));
  assert.doesNotMatch(login, /sdk-reference-tag-optional/);
  assert.match(login, /VILoginSuccess\]\([^)]+\)<\/span>\?/);
});

test('dictionary and array brackets stay outside the linked element', () => {
  const client = page('client/viclient.mdx');
  const calls = client.slice(client.indexOf('### calls [#calls]'), client.indexOf('### clientState [#clientstate]'));
  assert.match(calls, /### calls \[#calls\]/);
  assert.match(calls, /var<\/span>&#160;calls:&#160;\\\[<span className="sdk-reference-token-type">String<\/span>&#160;:&#160;<span className="sdk-reference-token-type">\[VICall\]\(\/api-reference\/iossdk2\/call\/vicall\)<\/span>\\\]&#160;&#123;/);
  assert.equal(calls.includes('[String : \\[VICall]'), false);
  assert.equal(calls.includes('[String: [VICall]]'), false);
  const call = page('call/vicall.mdx');
  const endpoints = call.slice(call.indexOf('### endpoints [#endpoints]'), call.indexOf('### localVideoStreams [#localvideostreams]'));
  assert.match(endpoints, /var<\/span>&#160;endpoints:&#160;\\\[<span className="sdk-reference-token-type">\[VIEndpoint\]\(\/api-reference\/iossdk2\/call\/viendpoint\)<\/span>\\\]/);
  assert.equal(endpoints.includes('[\\[VIEndpoint]'), false);
});

test('optional Swift instance properties keep weak and read-only properties do not', () => {
  const client = page('client/viclient.mdx');
  const manager = client.slice(client.indexOf('### callManagerDelegate [#callmanagerdelegate]'), client.indexOf('### calls [#calls]'));
  assert.match(manager, /### callManagerDelegate \[#callmanagerdelegate\]/);
  assert.match(manager, /keyword">weak<\/span>&#160;<span className="sdk-reference-token-keyword">var<\/span>&#160;callManagerDelegate:&#160;<span className="sdk-reference-token-type">\[VIClientCallManagerDelegate\]\(\/api-reference\/iossdk2\/client\/viclientcallmanagerdelegate\)<\/span>\?/);
  const session = client.slice(client.indexOf('### sessionDelegate [#sessiondelegate]'));
  assert.match(session, /### sessionDelegate \[#sessiondelegate\]/);
  assert.match(session, /keyword">weak<\/span>&#160;<span className="sdk-reference-token-keyword">var<\/span>&#160;sessionDelegate:&#160;<span className="sdk-reference-token-type">\[VIClientSessionDelegate\]\(\/api-reference\/iossdk2\/client\/viclientsessiondelegate\)<\/span>\?/);
  const endpoint = page('call/viendpoint.mdx');
  const associated = endpoint.slice(endpoint.indexOf('### call [#call]'), endpoint.indexOf('### delegate [#delegate]'));
  assert.match(associated, /### call \[#call\]/);
  assert.match(associated, /var<\/span>&#160;call:&#160;<span className="sdk-reference-token-type">\[VICall\]\(\/api-reference\/iossdk2\/call\/vicall\)<\/span>&#160;&#123;/);
  assert.equal(associated.includes('weak'), false);
  const endpointDelegate = endpoint.slice(endpoint.indexOf('### delegate [#delegate]'));
  assert.match(endpointDelegate, /keyword">weak<\/span>&#160;<span className="sdk-reference-token-keyword">var<\/span>&#160;delegate:/);
  const audio = page('hardware/viaudiomanager.mdx');
  const audioDelegate = audio.slice(audio.indexOf('### delegate [#delegate]'), audio.indexOf('### mode [#mode]'));
  assert.match(audioDelegate, /var<\/span>&#160;delegate:&#160;<span className="sdk-reference-token-type">\[VIAudioManagerDelegate\]/);
  assert.equal(audioDelegate.includes('weak'), false);
});

test('readonly is emitted only when the snapshot sets it', () => {
  const call = page('call/vicall.mdx');
  const video = call.slice(call.indexOf('### isVideoEnabled'), call.indexOf('### videoSource'));
  assert.match(video, /&#123;&#160;<span className="sdk-reference-token-keyword">get<\/span>&#160;&#125;/);
  assert.doesNotMatch(video, /get<\/span>&#160;<span className="sdk-reference-token-keyword">set/);
  const uuid = call.slice(call.indexOf('### callKitUUID'), call.indexOf('### endpoints'));
  assert.doesNotMatch(uuid, /&#123;/);
  assert.doesNotMatch(uuid, /\{ get set \}/);
  assert.doesNotMatch(call, /Read-only/);
  const level = page('call/viqualityissuelevel.mdx');
  const cases = [...level.matchAll(/### (none|minor|major|critical) /g)].map(match => match[1]);
  assert.deepEqual(cases, ['none', 'minor', 'major', 'critical']);
  assert.match(page('client/viclient.mdx'), /sdk-reference-tag-deprecated">Deprecated/);
  assert.match(page('client/viclient.mdx'), /<Warning>/);
});

test('changelog keeps version headings and the verified login-error alias', () => {
  const log = page('changelog.mdx');
  assert.match(log, /<a className="sdk-reference-anchor" id="release-2-60-0" \/>\n\n## 2\.60\.0\n/);
  assert.match(log, /id="release-2-50-0-beta" \/>\n\n## 2\.50\.0-beta\n/);
  assert.match(log, /id="release-2-46-12" \/>\n\n## 2\.46\.12\n/);
  assert.match(log, /\[VILoginErrorCodeMAUAccessDenied\]\(\/api-reference\/iossdk2\/client\/viloginerrorcode#viloginerrorcodemauaccessdenied\)/);
  assert.doesNotMatch(log, /\/call\/viloginerrorcode/);
  assert.match(log, /\[VIRemoteVideoStream startReceivingWithCompletion:\]\(\/api-reference\/iossdk2\/call\/viremotevideostream#startreceiving\)/);
  assert.match(log, /\[VIVideoRendererView\]\(\/api-reference\/iossdk2\/hardware\/vivideorendererview\)/);
  for (const target of removedLinkTargets) assert.equal(log.includes(target), false);
  assert.match(log, /VIClient connect and VIClient connectWithConnectivityCheck:gateways:/);
  assert.match(page('hardware/virotation.mdx'), /case<\/span>&#160;\\_90/);
});

test('routes stay on iossdk2 and do not claim the v3 iossdk tree', async () => {
  assert.ok(result.pages.has('call/vicall.mdx'));
  assert.ok([...result.pages.keys()].every(file => !file.startsWith('iossdk/')));
  assert.equal(result.navigation.icon, undefined);
  const call = result.navigation.contents.find(node => node.section === 'Call');
  assert.equal(call.icon, 'fa-duotone fa-phone');
  assert.equal(call.contents.find(node => node.page === 'Overview').icon, 'fa-duotone fa-book-open');
  assert.equal(call.contents.find(node => node.page === 'VICall').icon, './docs/assets/sdk-icons/class.svg');
  const delegate = call.contents.find(node => node.page === 'VICallDelegate');
  assert.equal(delegate.icon, './docs/assets/sdk-icons/interface.svg');
  for (const [file, source] of result.pages) {
    await assert.doesNotReject(async () => compile({ value: source, path: file }), file);
  }
  const docs = fs.readFileSync(path.join(repo, 'fern/docs.yml'), 'utf8').replaceAll('\r\n', '\n');
  assert.match(docs, /slug: iossdk2\n/);
  assert.match(docs, /slug: iossdk\n/);
  assert.match(docs, /path: docs\/pages\/api-reference\/iossdk\/overview\.mdx/);
});

test('iOS v2 reference keeps its version-specific routes', () => {
  assert.equal(result.navigation.slug, 'iossdk2');
  assert.ok(result.symbols.some(symbol => symbol.url.startsWith('/api-reference/iossdk2/')));
});
