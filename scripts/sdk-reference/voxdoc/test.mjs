import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '@mdx-js/mdx';
import { createResolver } from '../lib/links.mjs';
import { buildModel, generateVoxdoc, PLATFORMS, rewriteMarkdownLinks, safeMdx } from './generate.mjs';
import { extractDocumentedDefault, plainDeclaration } from './render.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const results = new Map(Object.keys(PLATFORMS).map(platform => [platform, generateVoxdoc({ platform })]));
const input = platform => JSON.parse(fs.readFileSync(path.join(HERE, 'input', `${platform}.json`), 'utf8'));

function markdownLinkLabels(text) {
  const labels = [];
  for (let index = 0; index < text.length; index++) {
    if (text[index] !== '[' || text[index - 1] === '\\') continue;
    let cursor = index + 1;
    let label = '';
    while (cursor < text.length && text[cursor] !== '\n') {
      if (text[cursor] === '\\') {
        label += text.slice(cursor, cursor + 2);
        cursor += 2;
        continue;
      }
      if (text[cursor] === ']') {
        if (text[cursor + 1] === '(') labels.push(label);
        break;
      }
      label += text[cursor];
      cursor++;
    }
  }
  return labels;
}

function rawLinkCount(value) {
  if (Array.isArray(value)) return value.reduce((n, item) => n + rawLinkCount(item), 0);
  if (value && typeof value === 'object') return Object.values(value).reduce((n, item) => n + rawLinkCount(item), 0);
  return typeof value === 'string' ? [...value.matchAll(/\]\(/g)].length : 0;
}

test('every original link occurrence survives as an audited resolved/external edge', () => {
  for (const [platform, result] of results) {
    const tree = input(platform);
    assert.equal(result.edges.length, rawLinkCount(tree), platform);
    assert.equal(result.stats.unresolved, 0, platform);
    assert.equal(result.coverage.missingSourceIdentifiers.length, 0, platform);
    assert.ok(result.edges.every(edge => edge.target && edge.from && edge.context));
    assert.equal(new Set(result.symbols.map(symbol => symbol.id)).size, result.symbols.length, `${platform}: unique occurrence IDs`);
  }
  assert.equal(results.get('android').coverage.sourceIdentifierOccurrences, 619);
  assert.equal(results.get('web').coverage.sourceIdentifierOccurrences, 1462);
  assert.equal(results.get('web').coverage.sourceKinds.constructor, undefined);
});

test('same-name property and nested interface resolve to distinct exact locations', () => {
  const resolver = createResolver(results.get('android').symbols, { caseInsensitiveAliases: true });
  const property = resolver.resolve('/docs/references/androidsdk3/android/sdk/calls/videostream#onsizechangedcallback');
  const nestedType = resolver.resolve('/docs/references/androidsdk3/android/sdk/calls/VideoStream/OnSizeChangedCallback');
  assert.equal(property, '/api-reference/androidsdk3/android/sdk/calls/videostream#onsizechangedcallback');
  assert.equal(nestedType, '/api-reference/androidsdk3/android/sdk/calls/videostream/onsizechangedcallback');
  assert.notEqual(property, nestedType);
  assert.equal(resolver.resolve('/docs/references/androidsdk3'), '/api-reference/androidsdk3/overview');
  assert.equal(createResolver(results.get('web').symbols).resolve('/docs/references/websdk-v5'), '/api-reference/websdk5/overview');
});

test('all constructor overloads remain addressable and legacy ctor points to their group', () => {
  const result = results.get('android');
  const audio = result.overloadGroups.find(group => group.original.endsWith('.audiofile.ctor'));
  assert.equal(audio.overloads.length, 3);
  assert.equal(new Set(audio.overloads.map(overload => overload.url)).size, 3);
  const resolver = createResolver(result.symbols);
  assert.equal(resolver.resolve('/docs/references/androidsdk3/android/sdk/core/audio/audiofile#ctor'), audio.url);
  for (const overload of audio.overloads) assert.match(overload.url, /#ctor-[a-f0-9]{10}$/);
  const fileLogger = result.overloadGroups.find(group => group.original.endsWith('.filelogger.ctor'));
  assert.equal(fileLogger.overloads.length, 2);
  assert.equal(new Set(fileLogger.overloads.map(overload => overload.url)).size, 2);
  assert.equal(resolver.resolve('/docs/references/androidsdk3/android/sdk/logging/filelogger#ctor'), fileLogger.url);
  for (const overload of fileLogger.overloads) assert.match(overload.url, /#ctor-[a-f0-9]{10}$/);
});

test('Android publishes top-level logging, video effects, and video processor packages', () => {
  const android = results.get('android');
  const oldBase = '/api-reference/androidsdk3/android/sdk/core/logging';
  const nativeBase = '/api-reference/androidsdk3/android/sdk/logging';
  const overview = android.pages.get('overview.mdx');
  const resolver = createResolver(android.symbols, { caseInsensitiveAliases: true });
  assert.deepEqual(android.navigation.contents.slice(1).map(section => section.slug), [
    'android/sdk/calls',
    'android/sdk/core',
    'android/sdk/logging',
    'android/sdk/renderer/compose',
    'android/sdk/video/effects',
    'android/sdk/video/processor',
  ]);
  assert.match(overview, /android\/sdk\/logging\/overview/);
  assert.match(overview, /android\/sdk\/video\/effects\/overview/);
  assert.match(overview, /android\/sdk\/video\/processor\/overview/);
  assert.doesNotMatch(overview, /android\/sdk\/core\/logging/);
  assert.match(overview, /\[Changelog\]\(\/api-reference\/androidsdk3\/changelog\)/);
  assert.doesNotMatch(android.pages.get('android/sdk/core/overview.mdx'), /core\/logging/);
  assert.equal(
    resolver.resolve('/docs/references/androidsdk3/android/sdk/video/effects/background/blur#medium_strength'),
    '/api-reference/androidsdk3/android/sdk/video/effects/background/blur#companion_medium_strength',
  );
  const incoming = android.edges.find(edge => edge.from === 'references.androidsdk3.android.sdk.core.vicore.logging');
  assert.equal(incoming.target, '/docs/references/androidsdk3/android/sdk/logging/Logging');
  assert.equal(incoming.url, `${nativeBase}/logging`);
  assert.equal(incoming.status, 'resolved');
  assert.deepEqual(android.redirects, ['overview', 'filelogger', 'logger', 'logging', 'loglevel'].map(suffix => ({
    source: `${oldBase}/${suffix}`,
    destination: `${nativeBase}/${suffix}`,
  })));
  assert.ok([...android.pages.keys()].every(file => !file.startsWith('android/sdk/core/logging/')));
  assert.ok(android.pages.has('android/sdk/logging/filelogger.mdx'));
  assert.ok(android.pages.has('android/sdk/video/effects/overview.mdx'));
  assert.ok(android.pages.has('android/sdk/video/processor/overview.mdx'));
});

test('source namespace fragments merge without losing event payloads or metadata', () => {
  const web = results.get('web');
  assert.equal(web.coverage.sourceKinds.ref_folder, 158);
  assert.ok(web.symbols.filter(symbol => symbol.kind === 'ref_folder').length < 147);
  const call = web.pages.get('call/callevents/callevent.mdx');
  assert.match(call, /CallUpgrade/);
  assert.match(call, /sdk-reference-tag-since">Since 5\.2\.0<\/span>/);
  assert.doesNotMatch(call, /\*\*Since:\*\*/);
  assert.match(web.pages.get('call/callevents/callupgradepayload.mdx'), /### accept \[#accept\]/);
  assert.match(web.pages.get('core/core.mdx'), /Throws/);
  const changelog = web.pages.get('changelog.mdx');
  assert.match(changelog, /5\.4\.0 \(Nov 26, 2026\)/);
  assert.match(web.pages.get('videoprocessor/overview.mdx'), /\[VideoProcessor\]\(\/api-reference\/websdk5\/videoprocessor\/videoprocessor\)/);
  assert.match(web.pages.get('videoprocessoradvancedmodel/overview.mdx'), /\[VideoProcessorAdvancedModel\]\(\/api-reference\/websdk5\/videoprocessoradvancedmodel\/videoprocessoradvancedmodel\)/);
  const deprecated = web.pages.get('stream/audioprocessingtype.mdx');
  assert.match(deprecated, /sdk-reference-tag-deprecated">Deprecated<\/span>/);
  assert.match(deprecated, /<Warning>\n\nUse \[AudioProcessingPreset\]\(\/api-reference\/websdk5\/stream\/audioprocessingpreset\) instead\./);
  assert.doesNotMatch(deprecated, /\*\*Deprecated:\*\*/);
  assert.match(changelog, /5\.0\.0 \(Oct 22, 2025\)/);
  assert.match(changelog, /packetsLost/);
});

test('every symbol URL addresses an existing page and explicit anchor exactly once', () => {
  for (const [platform, result] of results) {
    const prefix = `/api-reference/${PLATFORMS[platform].route}/`;
    for (const symbol of result.symbols) {
      assert.ok(symbol.url.startsWith(prefix), symbol.id);
      const [relative, anchor] = symbol.url.slice(prefix.length).split('#');
      const page = result.pages.get(`${relative}.mdx`);
      assert.ok(page, `${symbol.id}: ${relative}`);
      if (anchor) assert.equal(anchorCount(page, anchor), 1, `${symbol.id}: ${anchor}`);
    }
  }
});

function anchorCount(page, anchor) {
  const prose = page.replace(/```[\s\S]*?```/g, '');
  const attributes = [...prose.matchAll(/\bid=["']([^"']+)["']/g)].filter(match => match[1] === anchor).length;
  const headings = [...prose.matchAll(/^#{1,6}[ \t]+(.*)$/gm)].filter(match => match[1].trim().endsWith(`[#${anchor}]`)).length;
  return attributes + headings;
}

function memberSection(page, anchor) {
  const marker = `[#${anchor}]`;
  const start = page.indexOf(marker);
  assert.ok(start >= 0, anchor);
  const rest = page.slice(start + marker.length);
  const next = rest.search(/\n#{2,3} /);
  return page.slice(Math.max(0, page.lastIndexOf('\n', start)), start + marker.length + (next < 0 ? rest.length : next));
}

test('Kotlin optional parameters are metadata, nullable source types stay nullable', () => {
  const call = results.get('android').pages.get('android/sdk/calls/call.mdx');
  assert.match(call, /fun<\/span> hangup\(headers: Map&lt;String, String&gt;\?\): Unit/);
  assert.doesNotMatch(call, /headers\?:/);
  assert.doesNotMatch(call, /headers: Map&lt;String, String&gt;\? =/);
  assert.match(call, /id="hangup-parameter-headers"[\s\S]*?\*\*headers\*\* <span className="sdk-reference-field-type">Map&lt;String, String&gt;\?<\/span>[\s\S]*?sdk-reference-tag-optional">Optional</);
  const callback = call.split('id="hold-parameter-callback"')[1].split('id="')[0];
  assert.match(callback, /\*\*callback\*\* <span className="sdk-reference-field-type">\[CallCallback\]\([^)]*\)\?<\/span>/);
  assert.match(callback, /sdk-reference-tag-required">Required</);
  assert.doesNotMatch(callback, /sdk-reference-tag-optional/);
  assert.doesNotMatch(call, /`\?`/);
  const camera = results.get('android').pages.get('android/sdk/calls/video/cameradevice.mdx');
  assert.match(camera, /var<\/span> autoFocus: Boolean/);
  assert.doesNotMatch(camera, /var<\/span> autoFocus: Boolean =/);
});

test('Web method content keeps type links, source optionality, and errors within their canonical blocks', () => {
  const page = results.get('web').pages.get('call/call.mdx');
  const answer = memberSection(page, 'answer');
  assert.match(answer, /sdk-reference-token-member">answer<\/span><span className="sdk-reference-token-punctuation">\(<\/span><span className="sdk-reference-token-param">settings<\/span><span className="sdk-reference-token-punctuation">\?<\/span><span className="sdk-reference-token-punctuation">:<\/span>&#160;<span className="sdk-reference-token-type">\[CallSettings\]\(\/api-reference\/websdk5\/call\/callsettings\)<\/span>/);
  assert.match(answer, /sdk-reference-token-type">Promise<\/span><span className="sdk-reference-token-punctuation">&lt;<\/span><span className="sdk-reference-token-keyword">void<\/span>/);
  assert.match(answer, /id="answer-parameter-settings"[\s\S]*?\[CallSettings\]\(\/api-reference\/websdk5\/call\/callsettings\)<\/span>/);
  assert.match(answer, /sdk-reference-tag-optional">Optional<\/span>/);
  assert.doesNotMatch(answer, /\bRequired\b/);
  assert.match(answer, /\*\*Throws\*\*[\s\S]*?\[CallWrongDirectionError\]\([^)]*\/callwrongdirectionerror\)/);
  assert.doesNotMatch(answer, /\*\*Type:\*\*/);
  assert.doesNotMatch(answer, /\*\*Returns:\*\*/);
  const addStream = memberSection(page, 'addstream');
  assert.match(addStream, /sdk-reference-signature[\s\S]*?\[LocalStream\]\([^)]*\/localstream\)/);
  assert.match(addStream, /\*\*Throws\*\*[\s\S]*?\[StreamTypeMismatchError\]\([^)]*\/streamtypemismatcherror\)/);
  assert.doesNotMatch(page, /\| Parameter \|/);
  assert.doesNotMatch(page, /^## Companion$/m);
});

test('unknown source links fail visibly and retain the raw target and location', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'voxdoc-missing-'));
  try {
    const file = path.join(directory, 'input.json');
    fs.writeFileSync(file, JSON.stringify([{ kind: 'module', title: 'Core', fqdn: 'references.androidsdk3.core', description: '[Missing](/docs/references/androidsdk3/core/missing)' }]));
    const result = generateVoxdoc({ platform: 'android', inputPath: file, sourceAliasCorrections: [] });
    assert.equal(result.stats.unresolved, 1);
    assert.equal(result.edges[0].target, '/docs/references/androidsdk3/core/missing');
    assert.equal(result.edges[0].status, 'unresolved');
    assert.equal(result.edges[0].reason, 'missing-target');
    assert.match(result.pages.get('core/overview.mdx'), /\[Missing\]\(\/docs\/references\/androidsdk3\/core\/missing\)/);
  } finally {
    for (const name of fs.readdirSync(directory)) fs.unlinkSync(path.join(directory, name));
    fs.rmdirSync(directory);
  }
});

test('unknown source kinds are rejected instead of being omitted', () => {
  assert.throws(() => buildModel([{ kind: 'new_unknown_type', fqdn: 'references.androidsdk3.unknown' }], PLATFORMS.android), /Unknown VoxDoc kind/);
});

test('Markdown link parser preserves balanced URL parentheses and prose/code hazards', () => {
  const targets = [];
  const source = '[Apple](https://example.test/a(b)) and [Core](/docs/references/x/core)';
  const rewritten = rewriteMarkdownLinks(source, target => { targets.push(target); return `https://new.test/${targets.length}`; });
  assert.deepEqual(targets, ['https://example.test/a(b)', '/docs/references/x/core']);
  assert.equal(rewritten, '[Apple](https://new.test/1) and [Core](https://new.test/2)');
  const safe = safeMdx('A <Type> and {value}. `Map<T>`\n\n```typescript\nconst a = { foo: 1 };\n```');
  assert.match(safe, /&lt;Type>/);
  assert.match(safe, /\\\{value\\\}/);
  assert.match(safe, /`Map<T>`/);
  assert.match(safe, /const a = \{ foo: 1 \};/);
});

test('raw login-hash formulas and the exact username example become inline code', () => {
  const formula = 'MD5(oneTimeKey+"|"+MD5(user+":voximplant.com:"+password))';
  const coded = '`' + formula + '`';
  const rn = 'Hash that is generated by the following formula: ' + formula + '.\nPlease note that here user is just a user name, without app name, account name or anything else after "@".';
  assert.equal(safeMdx(rn), rn.replace(formula, coded));
  const flutter = 'Hash that has been generated using following formula:\n' + formula + '.';
  assert.equal(safeMdx(flutter), flutter.replace(formula, coded));
  const android = 'Hash that has been generated via the following formula: ' + formula;
  assert.equal(safeMdx(android), android.replace(formula, coded));
  const username = '"username@appname.accname.voximplant.com"';
  const wrapped = '"`username@appname.accname.voximplant.com`"';
  assert.equal(safeMdx('The format is: ' + username), 'The format is: ' + wrapped);
  assert.equal(safeMdx('The format is: ' + username + '.'), 'The format is: ' + wrapped + '.');
  assert.equal(safeMdx('Формат: ' + username + '.'), 'Формат: ' + wrapped + '.');
  assert.equal(safeMdx(safeMdx(rn)), safeMdx(rn));
  assert.equal(safeMdx(safeMdx('The format is: ' + username + '.')), safeMdx('The format is: ' + username + '.'));
});

test('coded formulas, fenced formulas, and other quotations stay unchanged', () => {
  const formula = 'MD5(oneTimeKey+"|"+MD5(user+":voximplant.com:"+password))';
  const web = 'Hash that has been generated via the following formula:\n`' + formula + '`\n.';
  assert.equal(safeMdx(web), web);
  const android = 'Hash that is generated via the following formula: `' + formula + '`\n\nPlease note that here user is just a user name, without app name, account name or anything else after "@".';
  assert.equal(safeMdx(android), android);
  const ios = 'Hash that has been generated via the following formula: ``' + formula + '``';
  assert.equal(safeMdx(ios), ios);
  const fenced = 'Hash that has been generated via the following formula:\n```objectivec\n' + formula + '\n```\n\nPlease note that the user field is a username only, without app name, account name or anything else after "@".\n\nSo if you pass myuser@myapp.myacc.voximplant.com as a username, you should only use myuser while computing this hash.';
  assert.equal(safeMdx(fenced), fenced);
  assert.equal(safeMdx('<code>' + formula + '</code>'), '`' + formula + '`');
  const untouched = [
    'e.g. \'username@appname.accname\' and "hello"',
    'MD5(oneTimeKey + "|" + MD5(user + ":voximplant.com:" + password))',
    'The format is: "`username@appname.accname.voximplant.com`"',
    'The format is: `"username@appname.accname.voximplant.com"`',
    'like someuser@someapp.youraccount.voximplant.com',
  ];
  for (const sample of untouched) assert.equal(safeMdx(sample), sample);
});

test('documented defaults move into signatures only when the expression is unambiguous', () => {
  const conditional = extractDocumentedDefault('Whether autofocus is enabled. The default value is true if supported.');
  assert.equal(conditional, null);
  assert.equal(extractDocumentedDefault('The default value is true (if supported).'), null);
  const sole = extractDocumentedDefault('The default value is false.');
  assert.equal(sole.plain, 'false');
  assert.equal(sole.prose, 'The default value is false.');
  const zero = extractDocumentedDefault('Rotation of the frame buffer in degrees.\n\nThe default value is 0.');
  assert.equal(zero.plain, '0');
  assert.match(zero.prose, /^Rotation of the frame buffer in degrees\.$/);
  assert.equal(extractDocumentedDefault('The default value is an empty list.'), null);
  const file = extractDocumentedDefault('Log file name.\n\nThe default value is voximplant_sdk_logs.txt.', 'String');
  assert.equal(file.plain, '"voximplant_sdk_logs.txt"');
  assert.equal(file.prose, 'Log file name.');
  const linked = extractDocumentedDefault('Preferred codec. [VideoCodec.Auto](/api-reference/androidsdk3/codec#auto) (640x480).');
  assert.equal(linked, null);
  const noted = extractDocumentedDefault('Use the preset.\n\nThe default value is [CameraResolution.Medium](/api-reference/androidsdk3/cameraresolution#medium) (640x480).');
  assert.equal(noted.plain, 'CameraResolution.Medium');
  assert.match(noted.prose, /\(640x480\)/);
  const preset = extractDocumentedDefault('Heavy blur preset. The value is 0.75.', 'Float', { propertyValue: true });
  assert.equal(preset.plain, '0.75f');
  assert.equal(preset.prose, 'Heavy blur preset.');
  assert.equal(extractDocumentedDefault('The value is 0.75.'), null);
  assert.equal(extractDocumentedDefault('The default value is 2.5. More details.', 'Double').plain, '2.5');
  const byDefault = extractDocumentedDefault('Preferred codec. [VideoCodec.Auto](/api-reference/androidsdk3/codec#auto) by default.');
  assert.equal(byDefault.plain, 'VideoCodec.Auto');
  assert.equal(byDefault.prose, 'Preferred codec.');
  const number = extractDocumentedDefault('Interval in milliseconds. Default 5000. should be multiple of 500.');
  assert.equal(number.plain, '5000');
  assert.match(number.prose, /should be multiple of 500/);
});

test('Android and Web reference pages follow the reviewed declaration contract', () => {
  const android = results.get('android');
  const web = results.get('web');
  const camera = android.pages.get('android/sdk/calls/video/cameradevice.mdx');
  const resolution = android.pages.get('android/sdk/calls/video/cameraresolution.mdx');
  const audio = android.pages.get('android/sdk/core/audio/audiofile.mdx');
  const blur = android.pages.get('android/sdk/video/effects/background/blur.mdx');
  const core = android.pages.get('android/sdk/core/vicore.mdx');
  const call = android.pages.get('android/sdk/calls/call.mdx');
  assert.match(camera, /title: "CameraDevice"\n/);
  assert.doesNotMatch(camera, /\(interface\)|\(class\)|\(object\)|\(enum\)/);
  assert.ok(camera.indexOf('Provides information about the camera device.') < camera.indexOf('interface</span> CameraDevice'));
  assert.doesNotMatch(camera, /^\[video\]\(/m);
  assert.doesNotMatch(camera, /sdk-reference-member-index|fa-function|\*\*Read-only\.\*\*/);
  assert.match(camera, /^### autoFocus \[#autofocus\]$/m);
  assert.match(camera, /var<\/span> flash: Boolean = <span className="sdk-reference-token-keyword">false<\/span>/);
  assert.match(camera, /The default value is true if supported\./);
  assert.match(camera, /val<\/span> id: String/);
  assert.match(core, /object<\/span> VICore/);
  assert.match(resolution, /class<\/span> CameraResolution/);
  assert.match(resolution, /^## Constructors \[#ctor\]$/m);
  assert.equal(anchorCount(resolution, 'ctor'), 1);
  assert.equal(anchorCount(resolution, 'constructors'), 1);
  assert.match(resolution, /CameraResolution\(width: Int, height: Int\)/);
  assert.doesNotMatch(resolution, /token-keyword">constructor</);
  assert.doesNotMatch(resolution, /### CameraResolution/);
  const properties = resolution.slice(resolution.indexOf('## Properties'), resolution.indexOf('## Companion'));
  assert.match(properties, /\[#height\]/);
  assert.doesNotMatch(properties, /companion_high/);
  assert.match(resolution, /## Companion[\s\S]*\[#companion_high\][\s\S]*\[#companion_low\][\s\S]*\[#companion_medium\]/);
  assert.match(blur, /\[#companion_heavy_strength\][\s\S]*\[#companion_light_strength\][\s\S]*\[#companion_medium_strength\]/);
  assert.match(blur, /HEAVY\\_STRENGTH: Float = 0\.75f/);
  assert.match(audio, /^## Constructors \[#ctor\]$/m);
  assert.match(audio, /### Overload 1 \[#ctor-/);
  assert.match(audio, /AudioFile\(uri: Uri,/);
  assert.match(audio, /AudioFile\(url: String,/);
  assert.match(audio, /AudioFile\(resId: Int,/);
  assert.doesNotMatch(audio, /token-keyword">constructor</);
  assert.doesNotMatch(audio, /### AudioFile/);
  const answer = memberSection(call, 'answer');
  assert.match(answer, /sdk-reference-token-attribute">@Suppress\(…\)<\/span>/);
  assert.match(answer, /sdk-reference-token-attribute">@Throws\(CallException::class\)<\/span>/);
  assert.doesNotMatch(answer, /\*\*Annotations:\*\*/);
  assert.match(call, /fun<\/span>/);
  const logger = android.pages.get('android/sdk/logging/filelogger.mdx');
  assert.match(logger, /fileName: String = "voximplant\\_sdk\\_logs\.txt"/);
  assert.match(logger, /sizeBytes: Long = 2097152/);
  assert.match(logger, /level: \[LogLevel\]\([^)]+\) = \[LogLevel\.Info\]\([^)]+\)/);
  const nodes = web.symbols.find(symbol => symbol.kind === 'enum' && symbol.title === 'ConnectionNode');
  const nodePage = web.pages.get(`${nodes.url.replace('/api-reference/websdk5/', '')}.mdx`);
  assert.ok(nodePage.indexOf('[#node_9]') < nodePage.indexOf('[#node_10]'));
  assert.ok(nodePage.indexOf('[#node_2]') < nodePage.indexOf('[#node_10]'));
  const listener = memberSection(web.pages.get('call/call.mdx'), 'addeventlistener');
  assert.match(listener, /<br \/>&#160;&#160;&#160;&#160;<span className="sdk-reference-token-param">eventName<\/span>/);
  assert.match(listener, /sdk-reference-token-param">listener<\/span>[\s\S]*sdk-reference-token-param">event<\/span>[\s\S]*\[AnyCallEvent\]\(\/api-reference\/websdk5\/call\/callevents\/anycallevent\)[\s\S]*=&gt;[\s\S]*sdk-reference-token-keyword">void<\/span>[\s\S]*sdk-reference-token-type">Promise<\/span><span className="sdk-reference-token-punctuation">&lt;<\/span><span className="sdk-reference-token-keyword">void<\/span>/);
  const deviceType = android.pages.get('android/sdk/calls/video/cameradevicetype.mdx');
  assert.match(deviceType, /enum<\/span> <span className="sdk-reference-token-keyword">class<\/span> CameraDeviceType/);
  assert.match(deviceType, /sdk-reference-enum-case[\s\S]*### Back \[#back\][\s\S]*### Front \[#front\][\s\S]*### Unknown \[#unknown\]/);
  assert.match(deviceType, /### Back \[#back\]\n\n<a className="sdk-reference-permalink" href="#back" aria-label="Copy link to Back"/);
  assert.equal(anchorCount(deviceType, 'back'), 1);
  assert.match(listener, /<a className="sdk-reference-permalink" href="#addeventlistener" aria-label="Copy link to addEventListener"/);
});

test('all generated Android and Web pages compile as MDX and use platform-neutral style classes', async () => {
  let count = 0;
  for (const [platform, result] of results) {
    for (const [file, source] of result.pages) {
      assert.doesNotMatch(source, /className="[^"]*\bsdk-reference-swift(?:-field)?\b/, `${platform}/${file}`);
      await assert.doesNotReject(async () => compile({ value: source, path: `${platform}/${file}` }), `${platform}/${file}`);
      count++;
    }
  }
  assert.equal(count, 436);
});

test('Web SDK pages use badges, extends Error, and no Required labels', () => {
  const web = results.get('web');
  for (const [file, page] of web.pages) {
    assert.doesNotMatch(page, /\bRequired\b/, file);
    assert.doesNotMatch(page, /\*\*Since:\*\*/, file);
    assert.doesNotMatch(page, /\*\*Deprecated:\*\*/, file);
    assert.doesNotMatch(page, /\*\*Optional\.\*\*/, file);
    for (const heading of page.matchAll(/^#{2,6}[^\n]*$/gm)) {
      assert.doesNotMatch(heading[0], /Since|Optional|<span/, `${file}: ${heading[0]}`);
    }
  }
  const errors = web.symbols.filter(symbol => symbol.kind === 'error_class');
  assert.equal(errors.length, 60);
  for (const symbol of errors) {
    const relative = symbol.url.slice('/api-reference/websdk5/'.length);
    assert.equal(relative.includes('#'), false, symbol.id);
    const page = web.pages.get(`${relative}.mdx`);
    const plain = page.replace(/<[^>]+>/g, '').replaceAll('&#160;', ' ');
    assert.match(plain, new RegExp(`class ${symbol.title} extends Error`), symbol.title);
  }
  const call = web.pages.get('call/call.mdx');
  const listener = memberSection(call, 'addeventlistener');
  assert.match(listener, /sdk-reference-token-member">addEventListener</);
  assert.doesNotMatch(listener, /sdk-reference-tag/);
  assert.match(listener, /id="addeventlistener-parameter-eventname"[\s\S]*sdk-reference-field-header[\s\S]*sdk-reference-token-type">\[CallEvent\]/);
  assert.doesNotMatch(listener, /sdk-reference-tag-optional/);
  const options = web.pages.get('core/listeneroptions.mdx');
  for (const name of ['guard', 'once', 'signal']) {
    const section = memberSection(options, name);
    assert.match(section, /sdk-reference-member-actions[\s\S]*sdk-reference-tag-optional">Optional</, name);
    assert.doesNotMatch(section, new RegExp(`###[^\\n]*Optional`), name);
  }
  assert.match(memberSection(options, 'guard'), /sdk-reference-tag-since">Since 5\.1\.0<\/span> <span className="sdk-reference-tag sdk-reference-tag-optional">Optional</);
  assert.doesNotMatch(options, /5\.1\.0Optional/);
  assert.match(memberSection(options, 'signal'), /sdk-reference-tag-since">Since 5\.1\.0</);
  assert.doesNotMatch(memberSection(options, 'once'), /Since 5\./);
  const connected = memberSection(web.pages.get('call/callevents/callevent.mdx'), 'connected');
  assert.match(connected, /sdk-reference-token-member">Connected<\/span>&#160;<span className="sdk-reference-token-punctuation">=<\/span>&#160;<span className="sdk-reference-token-string">\{"\\"Connected\\""\}/);
  assert.doesNotMatch(connected, /[“”]/);
  assert.match(connected, /id="connected-parameter-headers"[\s\S]*sdk-reference-tag-optional">Optional</);
  assert.match(connected, /id="connected-parameter-videosendingstatus"[\s\S]*sdk-reference-tag-since">Since 5\.2\.0</);
  assert.match(web.pages.get('stream/errors/videoprocessorhelpernotinitialized.mdx'), /sdk-reference-page-tags[\s\S]*Since 5\.4\.0/);
  const constraints = web.pages.get('stream/videoconstraints.mdx');
  assert.match(constraints, /\[VideoResolution\]\(\/api-reference\/websdk5\/stream\/videoresolution\)<\/span><span className="sdk-reference-token-punctuation">\\\[<\/span><span className="sdk-reference-token-punctuation">\\\]<\/span>/);
  assert.match(constraints, /sdk-reference-token-param">height<\/span>/);
  assert.doesNotMatch(constraints, /\\\[ExtendedVideoConstraints|height: number \| \\?\[ExtendedVideoConstraints/);
  const consts = web.symbols.filter(symbol => symbol.kind === 'const');
  assert.equal(consts.length, 9);
  for (const symbol of consts) {
    const relative = `${symbol.url.replace('/api-reference/websdk5/', '')}.mdx`;
    const page = web.pages.get(relative);
    assert.match(page, new RegExp(`sdk-reference-token-keyword">const</span>&#160;<span className="sdk-reference-token-member">${symbol.title}</span>`), symbol.title);
  }
  for (const [file, page] of web.pages) {
    for (const label of markdownLinkLabels(page)) {
      assert.equal(/[:\n]|\\\[/.test(label), false, `${file}: [${label}]`);
    }
  }
  const sincePages = [...web.pages.values()].filter(page => {
    const tags = page.match(/<div className="sdk-reference-tags sdk-reference-page-tags">([\s\S]*?)<\/div>/);
    return Boolean(tags?.[1].includes('>Since '));
  });
  assert.equal(sincePages.length, 40);
});

test('published Android v3 and Web v5 output stays byte-identical to the committed pages', () => {
  for (const platform of ['android', 'web']) {
    const result = results.get(platform);
    const reportPath = path.join(HERE, 'reports', `${platform}.json`);
    assert.equal(fs.readFileSync(reportPath, 'utf8'), `${JSON.stringify(result.manifest, null, 2)}\n`);
    for (const [file, text] of result.pages) {
      const published = path.join(HERE, '../../../fern/docs/pages/api-reference', PLATFORMS[platform].route, file);
      assert.equal(fs.readFileSync(published, 'utf8'), text, published);
    }
    assert.equal(result.manifest.placement, undefined, platform);
  }
  assert.match(JSON.stringify(results.get('web').navigation), /sdk-icons/);
  assert.match(JSON.stringify(results.get('android').navigation), /sdk-icons/);
  assert.equal(results.get('android').navigation.icon, undefined);
});

test('Kotlin constructors use the source class name, typed arguments, and existing anchors', () => {
  assert.equal(plainDeclaration({ kind: 'constructor', title: 'CallSettings', params: [] }, 'kotlin'), 'CallSettings()');
  assert.equal(
    plainDeclaration({ kind: 'constructor', title: 'Image', params: [{ title: 'bitmap', types: ['Bitmap'] }] }, 'kotlin'),
    'Image(bitmap: Bitmap)',
  );
  assert.equal(
    plainDeclaration({
      kind: 'constructor',
      title: 'FileLogger',
      params: [{ title: 'fileName', types: ['String'], description: 'Log file name.\n\nThe default value is voximplant_sdk_logs.txt.', optional: true }],
    }, 'kotlin'),
    'FileLogger(fileName: String = "voximplant_sdk_logs.txt")',
  );
  assert.equal(
    plainDeclaration({
      kind: 'constructor',
      title: 'VideoFlags',
      params: [{ title: 'receiveVideo', types: ['boolean'] }, { title: 'sendVideo', types: ['boolean'] }],
    }, 'java'),
    'VideoFlags(boolean receiveVideo, boolean sendVideo)',
  );
  assert.throws(() => plainDeclaration({ kind: 'constructor', title: '', fqdn: 'references.androidsdk3.missing.ctor', params: [] }, 'kotlin'), /source class name/);

  const android = results.get('android');
  const settings = android.pages.get('android/sdk/calls/callsettings.mdx');
  const image = android.pages.get('android/sdk/video/effects/backgroundsource/image.mdx');
  const audio = android.pages.get('android/sdk/core/audio/audiofile.mdx');
  const logger = android.pages.get('android/sdk/logging/filelogger.mdx');
  const push = android.pages.get('android/sdk/core/pushconfig.mdx');
  const blur = android.pages.get('android/sdk/video/effects/background/blur.mdx');
  assert.match(settings, /CallSettings\(\)/);
  assert.equal(anchorCount(settings, 'ctor'), 1);
  assert.equal(anchorCount(settings, 'constructors'), 1);
  assert.match(settings, /^## Constructors \[#ctor\]$/m);
  assert.doesNotMatch(settings, /### CallSettings/);
  assert.match(image, /Image\(bitmap: Bitmap\)/);
  assert.match(image, /id="ctor-parameter-bitmap"[\s\S]*sdk-reference-tag-required">Required</);
  assert.match(image, /^## Constructors \[#ctor\]$/m);
  assert.match(audio, /### Overload 1 \[#ctor-/);
  assert.match(audio, /### Overload 2 \[#ctor-/);
  assert.match(audio, /### Overload 3 \[#ctor-/);
  assert.equal(anchorCount(audio, 'constructors'), 1);
  assert.match(logger, /FileLogger\(<br \/>&#160;&#160;&#160;&#160;filePath: File,/);
  assert.match(logger, /fileName: String = "voximplant\\_sdk\\_logs\.txt"/);
  assert.match(logger, /applicationContext: Context,/);
  assert.match(logger, /### Overload 1 \[#ctor-/);
  assert.match(logger, /### Overload 2 \[#ctor-/);
  assert.match(blur, /Blur\(strength: Float = \[MEDIUM\\_STRENGTH\]\(/);
  assert.match(blur, /id="ctor-parameter-strength"[\s\S]*sdk-reference-tag-optional">Optional</);
  const bundle = push.split('id="ctor-parameter-bundleid"')[1].split('id="')[0];
  assert.match(push, /PushConfig\(token: String, bundleId: String\?\)/);
  assert.match(bundle, /sdk-reference-field-type">String\?<\/span>/);
  assert.match(bundle, /sdk-reference-tag-required">Required</);
  assert.doesNotMatch(bundle, /sdk-reference-tag-optional/);
  for (const [file, page] of android.pages) {
    assert.doesNotMatch(page, /token-keyword">constructor</, file);
  }
});
