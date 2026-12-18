import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { compile } from '@mdx-js/mdx';
import { generateVoxdoc } from '../../voxdoc/generate.mjs';
import { platform } from './platform.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../../..');
const result = generateVoxdoc({ platform: 'reactnative-v2' });

test('public React Native v2 snapshot is the published 2.0.0 document', () => {
  const bytes = fs.readFileSync(path.join(here, 'input.json'));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), platform.sha256);
  const document = JSON.parse(bytes.toString('utf8'));
  assert.equal(document.fqdn, 'references.reactnative-v2');
  assert.equal(document.status, 'publish');
  assert.equal(JSON.stringify(document).includes('2.0.1'), false);
  assert.equal(result.provenance.version, '2.0.0');
  assert.equal(result.provenance.publicTag, 'v2.0.0');
  assert.equal(result.provenance.revision, '2958d4539bcc721e3572e476a3918b3cd3f4d6f6');
  assert.equal(result.provenance.sha256, platform.sha256);
  assert.equal(result.stats.unresolved, 0);
  assert.equal(result.coverage.missingSourceIdentifiers.length, 0);
});

test('React Native v2 keeps its modules, changelog, and platform tags', () => {
  assert.deepEqual(result.navigation.contents.filter(node => node.section).map(node => node.section), ['Calls', 'Core', 'Shared']);
  assert.equal(result.navigation.slug, 'reactnative-v2');
  assert.equal(result.placement.beforeSlug, 'fluttersdk');
  assert.deepEqual(result.placement.replaceSlugs, ['reactnative-v2']);
  const overview = result.pages.get('overview.mdx');
  assert.doesNotMatch(overview, /getting-started\/platform\/web/);
  assert.doesNotMatch(overview, /web-sdk-migration-guide/);
  assert.match(overview, /\[Calls\]\(\/api-reference\/reactnative-v2\/calls\/overview\)/);
  assert.match(overview, /\[Core\]\(\/api-reference\/reactnative-v2\/core\/overview\)/);
  assert.match(overview, /\[Shared\]\(\/api-reference\/reactnative-v2\/shared\/overview\)/);
  const changelog = result.pages.get('changelog.mdx');
  assert.match(changelog, /id="release-2-0-0" \/>\n\n## 2\.0\.0\n/);
  assert.match(changelog, /Initial release/);
  assert.doesNotMatch(changelog, /2\.0\.1/);
  const settings = result.pages.get('calls/call/callsettings.mdx');
  assert.match(settings, /sdk-reference-tag-platform">iOS<\/span>/);
  assert.match(settings, /callKitSupport/);
  const services = result.pages.get('core/mobileservices.mdx');
  assert.match(services, /sdk-reference-page-tags[\s\S]*sdk-reference-tag-platform">Android<\/span>/);
  const deviceType = result.pages.get('core/audio/audiodevicetype.mdx');
  assert.match(deviceType, /### Usb \[#usb\][\s\S]*sdk-reference-tag-platform">Android<\/span>/);
  assert.doesNotMatch(deviceType, /###[^ \n]*Android/);
});

test('React Native v2 uses reviewed TypeScript formatting and kind icons', async () => {
  const call = result.pages.get('calls/call/call.mdx');
  assert.match(call, /sdk-reference-typed/);
  assert.doesNotMatch(call, /sdk-reference-presentation-reviewed/);
  assert.match(call, /sdk-reference-token-member">addEventListener/);
  assert.doesNotMatch(call, /\bRequired\b/);
  const error = result.symbols.find(symbol => symbol.kind === 'error_class');
  const relative = error.url.replace('/api-reference/reactnative-v2/', '');
  const page = result.pages.get(`${relative}.mdx`);
  assert.match(page.replace(/<[^>]+>/g, '').replaceAll('&#160;', ' '), new RegExp(`class ${error.title} extends Error`));
  assert.equal(result.navigation.icon, undefined);
  const calls = result.navigation.contents.find(node => node.section === 'Calls');
  assert.equal(calls.icon, 'fa-duotone fa-phone');
  const callFolder = calls.contents.find(node => node.section === 'Call');
  assert.equal(callFolder.icon, 'fa-duotone fa-phone');
  const symbol = calls.contents.find(node => node.page === 'CallManager');
  assert.equal(symbol.icon, './docs/assets/sdk-icons/class.svg');
  assert.equal(result.navigation.contents.at(-1).page, 'Changelog');
  assert.equal(result.navigation.contents.at(-1).icon, 'fa-duotone fa-list-timeline');
  for (const [file, source] of result.pages) {
    await assert.doesNotReject(async () => compile({ value: source, path: file }), file);
  }
  const docs = fs.readFileSync(path.join(repo, 'fern/docs.yml'), 'utf8');
  assert.match(docs, /slug: reactnative-v2\n/);
  const slugAt = slug => {
    const at = docs.search(new RegExp(`^        slug: ${slug}$`, 'm'));
    assert.notEqual(at, -1, slug);
    return at;
  };
  const current = ['websdk5', 'androidsdk3', 'iossdk', 'reactnative-v2', 'fluttersdk'].map(slugAt);
  const legacy = ['websdk4', 'androidsdk', 'iossdk2', 'reactnative'].map(slugAt);
  for (let index = 1; index < current.length; index++) assert.ok(current[index - 1] < current[index], current[index]);
  assert.ok(current.at(-1) < legacy[0]);
  assert.ok(legacy[0] < legacy[1]);
  assert.ok(legacy[1] < legacy[2]);
  assert.ok(legacy[2] < legacy[3]);
  assert.match(docs, /path: docs\/pages\/api-reference\/reactnative\/overview\.mdx/);
  assert.match(docs, /source: \/api-reference\/websdk\n    destination: \/api-reference\/websdk5\/overview/);
  assert.equal(docs.includes('source: /api-reference/websdk5'), false);
});
