import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { compile } from '@mdx-js/mdx';
import { applyVariant } from './variants.mjs';
import { createResolver } from '../lib/links.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const input = JSON.parse(fs.readFileSync(path.join(here, 'input/ios.json'), 'utf8'));
const report = JSON.parse(fs.readFileSync(path.join(here, 'reports/ios.json'), 'utf8'));

test('DocC Objective-C patches preserve Swift and decode JSON-pointer reference keys', () => {
  const source = { identifier: { interfaceLanguage: 'swift' }, references: { 'doc://module/type': { title: 'swiftName()' } }, items: ['a', 'c'], variantOverrides: [{ traits: [{ interfaceLanguage: 'occ' }], patch: [{ op: 'replace', path: '/identifier/interfaceLanguage', value: 'occ' }, { op: 'replace', path: '/references/doc:~1~1module~1type/title', value: 'objcName:' }, { op: 'add', path: '/items/1', value: 'b' }] }] };
  const variant = applyVariant(source, 'occ');
  assert.equal(source.identifier.interfaceLanguage, 'swift');
  assert.equal(source.references['doc://module/type'].title, 'swiftName()');
  assert.equal(variant.references['doc://module/type'].title, 'objcName:');
  assert.deepEqual(variant.items, ['a', 'b', 'c']);
});

test('reference resolver detects ambiguity and distinguishes upstream external symbols', () => {
  const resolver = createResolver([{ id: 'first', url: '/sdk/type#first', aliases: ['/docs/references/sdk/type#first', 'ambiguous'] }, { id: 'second', url: '/sdk/type#second', aliases: ['ambiguous'] }], { caseInsensitiveAliases: true, legacyReferencePrefixes: ['/docs/references/sdk'], externalReferences: { NSObject: { url: null, reason: 'upstream-unresolvable-external-symbol' } } });
  assert.equal(resolver.resolve('/docs/references/sdk/TYPE#FIRST'), '/sdk/type#first');
  assert.equal(resolver.resolve('ambiguous'), 'ambiguous');
  assert.equal(resolver.edges.at(-1).reason, 'ambiguous');
  assert.equal(resolver.resolve('/docs/references/sdk/missing'), '/docs/references/sdk/missing');
  assert.equal(resolver.edges.at(-1).status, 'unresolved');
  assert.equal(resolver.resolve('NSObject'), null);
  assert.equal(resolver.edges.at(-1).status, 'external');
});

test('every source DocC identifier is published in Swift, mapped to a Swift alias, or excluded explicitly', () => {
  const symbolIDs = new Set(report.symbols.map(symbol => symbol.id));
  const aliases = new Map(report.legacyAliases.map(alias => [alias.id, alias.canonicalID]));
  const exclusions = new Map(report.exclusions.map(exclusion => [exclusion.id, exclusion.reason]));
  const text = report.pages.map(page => fs.readFileSync(path.join(root, page.path), 'utf8')).join('\n');
  for (const document of input.documents) {
    const id = document.id;
    assert.equal(Number(symbolIDs.has(id)) + Number(aliases.has(id)) + Number(exclusions.has(id)), 1, id);
    if (aliases.has(id)) assert.ok(symbolIDs.has(aliases.get(id)), id);
    if (exclusions.has(id)) assert.match(exclusions.get(id), /^(inherited-swiftui-(member|collection)|objective-c-only)$/);
  }
  const markers = [...text.matchAll(/\{\/\* sdk-symbol:([a-f0-9]+) language:(swift|occ) \*\/\}/g)].map(match => match[1] + ':' + match[2]);
  const expected = input.documents.length - aliases.size - exclusions.size;
  assert.equal(markers.length, expected);
  assert.equal(new Set(markers).size, expected);
  assert.doesNotMatch(text, /language:occ|<Tabs>|```objective-c|\*\*Referenced types:\*\*/);
  assert.equal(report.stats.unresolvedEdges, 0);
  assert.deepEqual(report.unsupported, []);
});

test('known SDK type links represented only by preciseIdentifier are retained', () => {
  const known = new Set(report.symbols.flatMap(symbol => [symbol.id, ...(symbol.aliases || [])]));
  const published = new Set(report.symbols.map(symbol => symbol.id));
  for (const document of input.documents.filter(document => published.has(document.id))) {
    const variant = document.variants.swift;
    for (const section of variant.primaryContentSections || []) for (const declaration of section.declarations || []) {
      for (const token of declaration.tokens) if (!token.identifier && known.has(token.preciseIdentifier)) {
        assert.ok(report.edges.some(edge => edge.from === document.id && edge.target === token.preciseIdentifier && edge.context === 'swift:declaration-precise' && edge.status === 'resolved'), `${document.id}: ${token.preciseIdentifier}`);
      }
    }
  }
});

test('module overviews describe the module and VIAudioDevice keeps its own members in the native table of contents', () => {
  const overview = report.pages.find(page => page.route === '/api-reference/iossdk/core/overview');
  const catalogue = fs.readFileSync(path.join(root, overview.path), 'utf8');
  assert.match(catalogue, /Core provides access to the Voximplant Cloud/);
  assert.doesNotMatch(catalogue, /## Classes|\[VIAudioDevice\]/);
  const page = report.pages.find(page => page.route === '/api-reference/iossdk/core/viaudiodevice');
  const text = fs.readFileSync(path.join(root, page.path), 'utf8');
  assert.match(text, /Class that represents an audio device\.\n\n<div className="sdk-reference-signature/);
  assert.match(text, /## Properties\n[\s\S]*### isActive\n[\s\S]*>var<\/span> isActive: <span[^>]+>Bool<\/span>/);
  assert.match(text, /## Methods\n[\s\S]*### isEqual\(_:\)\n/);
  assert.match(text, /### VIAudioDevice\.VIDeviceType\n[\s\S]*#### Values\n[\s\S]*##### <span className="sdk-reference-token-keyword">case<\/span> bluetooth\n/);
  assert.doesNotMatch(text, /\*\*(Topics|(Platforms|Availability):)\*\*/);
  assert.match(text, /VIDeviceType<\/span>\]\(\/api-reference\/iossdk\/core\/viaudiodevice#symbol-/);
  assert.equal([...text.matchAll(/>case<\/span> bluetooth/g)].length, 1);
});

test('VIClient parameters link SDK types in signature and field and preserve native callouts', () => {
  const page = report.pages.find(page => page.route === '/api-reference/iossdk/core/viclient');
  const text = fs.readFileSync(path.join(root, page.path), 'utf8');
  assert.match(text, /VINode<\/span>\]\(\/api-reference\/iossdk\/core\/vinode\)/);
  assert.match(text, /\*\*node\*\* <span className="sdk-reference-field-type">\[VINode\]\(\/api-reference\/iossdk\/core\/vinode\)/);
  assert.match(text, /<Note>/);
});

test('inherited Swift defaults keep old anchors without full cards, and enum payloads keep native links', () => {
  const renderer = report.pages.find(page => page.route.endsWith('/calls/virendererstate'));
  const text = fs.readFileSync(path.join(root, renderer.path), 'utf8');
  assert.match(text, /failure\(\[<span[^>]*>VIVideoSourceError<\/span>\]\(\/api-reference\/iossdk\/calls\/vivideosourceerror\)\)/);
  assert.match(text, /### ==\(_:_:\)/);
  for (const id of report.compactDefaults) {
    const symbol = report.symbols.find(entry => entry.id === id);
    const [route, anchor] = symbol.url.split('#');
    const owner = report.pages.find(page => page.route === route);
    const page = fs.readFileSync(path.join(root, owner.path), 'utf8');
    assert.ok(page.includes(`<span className="sdk-reference-anchor" id="${anchor}">`), id);
  }
});

test('all Swift enum cases use one compact declaration row and retain canonical, readable, and legacy anchors', () => {
  const source = new Map(input.documents.map(document => [document.id, document]));
  const cached = new Map();
  let cases = 0;
  for (const symbol of report.symbols) {
    const document = source.get(symbol.id);
    const metadata = document?.variants.swift.metadata;
    if (metadata?.symbolKind !== 'case') continue;
    cases++;
    const [route, canonical] = symbol.url.split('#');
    if (!cached.has(route)) {
      const page = report.pages.find(page => page.route === route);
      cached.set(route, fs.readFileSync(path.join(root, page.path), 'utf8'));
    }
    const text = cached.get(route);
    const rows = [...text.matchAll(/<div className="sdk-reference-enum-case sdk-reference-swift">([\s\S]*?)\n<\/div>/g)]
      .map(match => match[1]).filter(row => row.includes(`id="${canonical}"`));
    assert.equal(rows.length, 1, symbol.id);
    const row = rows[0];
    const name = metadata.fragments.find(token => token.kind === 'identifier').text;
    assert.ok(row.includes(`id="${name.toLowerCase()}"`), `${symbol.id}: readable fragment`);
    const heading = row.match(/^#{3,6} (.+)$/m)?.[1];
    assert.ok(heading, `${symbol.id}: native heading`);
    const plain = heading.replace(/<[^>]+>/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replaceAll('&gt;', '>').replaceAll('&lt;', '<').replace(/\\([\\`*_\[\]])/g, '$1');
    const tokens = document.variants.swift.primaryContentSections.find(section => section.kind === 'declarations').declarations[0].tokens;
    assert.equal(plain, tokens.map(token => token.text).join(''), `${symbol.id}: complete Swift declaration`);
    assert.equal([...row.matchAll(/>case<\/span>/g)].length, 1, `${symbol.id}: one declaration`);
    assert.doesNotMatch(row, /className="sdk-reference-signature/);
    for (const legacy of report.legacyAliases.filter(alias => alias.canonicalID === symbol.id)) {
      const oldHash = createHash('sha256').update(legacy.id).digest('hex').slice(0, 16);
      assert.ok(row.includes(`id="symbol-${oldHash}"`), `${symbol.id}: legacy fragment`);
      assert.ok(symbol.aliases.includes(legacy.id));
    }
  }
  assert.ok(cases > 100);
  const row = [...cached.values()].flatMap(text => [...text.matchAll(/<div className="sdk-reference-enum-case sdk-reference-swift">([\s\S]*?)\n<\/div>/g)])
    .map(match => match[1]).find(value => value.includes('id="failure"'));
  assert.match(row, /### <span[^>]*>case<\/span> failure\(\[<span[^>]*>VIVideoSourceError<\/span>\]\(\/api-reference\/iossdk\/calls\/vivideosourceerror\)\)/);
});

test('VINode directs users to the migrated iOS quickstart section', () => {
  const page = report.pages.find(entry => entry.route.endsWith('/core/vinode'));
  assert.match(fs.readFileSync(path.join(root, page.path), 'utf8'), /\]\(\/sdk\/i-os-and-mac-os\/getting-started#connect-and-log-in\)/);
  assert.ok(report.edges.some(edge => edge.target.endsWith('#connect-to-the-voximplant-cloud-and-log-in') && edge.status === 'resolved'));
});

test('the hidden Objective-C enum page retains old anchors and points to Swift cases', () => {
  const legacyID = 'doc://com.voximplant.VoximplantCore/documentation/VoximplantCore/VIDeviceType/VIDeviceTypeBluetooth';
  const entry = report.legacyAliases.find(alias => alias.id === legacyID);
  const canonical = report.symbols.find(symbol => symbol.id === entry.canonicalID);
  const page = report.pages.find(page => page.route.endsWith('/core/videvicetype'));
  const text = fs.readFileSync(path.join(root, page.path), 'utf8');
  assert.equal(page.cohort, 'compatibility');
  assert.ok(text.includes('id="symbol-563cd99e22c84fed"'));
  assert.ok(text.includes(`[bluetooth](${canonical.url})`));
  assert.equal(report.navigation.contents.find(section => section.slug === 'core').contents.find(entry => entry.slug === 'videvicetype').hidden, true);
});

test('VideoEffects publishes frame processing, blur strength, and iOS 18 availability', () => {
  const section = report.navigation.contents.find(entry => entry.slug === 'videoeffects');
  assert.equal(section.section, 'VideoEffects');
  const overview = fs.readFileSync(path.join(root, 'fern/docs/pages/api-reference/iossdk/overview.mdx'), 'utf8');
  assert.match(overview, /\[VideoEffects\]\(\/api-reference\/iossdk\/videoeffects\/overview\)/);
  const modulePage = report.pages.find(page => page.route === '/api-reference/iossdk/videoeffects/overview');
  assert.match(fs.readFileSync(path.join(root, modulePage.path), 'utf8'), /background blur, background replacement, and local video frame processing/);
  for (const route of ['/api-reference/iossdk/videoeffects/vivideoframeprocessor', '/api-reference/iossdk/videoeffects/viblurstrength']) {
    const page = report.pages.find(entry => entry.route === route);
    assert.match(fs.readFileSync(path.join(root, page.path), 'utf8'), /\*\*Availability:\*\* iOS 18\.0\+/);
  }
  const versions = report.exclusions.filter(exclusion => /VoximplantVideoEffectsVersion(Number|String)$/.test(exclusion.id));
  assert.equal(versions.length, 2);
  assert.ok(versions.every(exclusion => exclusion.reason === 'objective-c-only'));
});

test('all generated Swift MDX pages compile without inherited SwiftUI pages', async () => {
  for (const page of report.pages) {
    const text = fs.readFileSync(path.join(root, page.path), 'utf8');
    await compile(text, { development: false });
  }
  assert.ok(report.pages.every(page => !page.route.includes('/inherited-swiftui')));
  assert.ok(input.documents.every(document => new URL(document.sourceURL).hostname === 'voximplant.com'));
});
