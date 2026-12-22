import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { compile } from '@mdx-js/mdx';
import { generateVoxdoc } from '../../voxdoc/generate.mjs';
import { platform } from './platform.mjs';
import { rewriteWeb4Guides } from './guides.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../../..');
const result = generateVoxdoc({ platform: 'web4' });

test('public Web SDK v4 snapshot is the published 4.15.0-3039 document', () => {
  const bytes = fs.readFileSync(path.join(here, 'input.json'));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), platform.sha256);
  assert.equal(platform.sha256, 'f58182a21e003327e7c9f643416946257e1539f0630d10c12960e6554435a958');
  const document = JSON.parse(bytes.toString('utf8'));
  assert.equal(document.fqdn, 'references.websdk');
  assert.equal(document.kind, 'root');
  assert.notEqual(platform.reference, 'websdk-v5');
  assert.equal(platform.sourcePath, 'https://voximplant.com/api/v2/getDoc?fqdn=references.websdk');
  assert.equal(result.provenance.version, '4.15.0-3039');
  assert.equal(result.provenance.revision, '4.15.0-3039');
  assert.equal(result.provenance.sha256, platform.sha256);
  assert.equal(result.provenance.sourcePath, platform.sourcePath);
  assert.equal(result.stats.unresolved, 0);
  assert.equal(result.coverage.missingSourceIdentifiers.length, 0);
  assert.equal(result.edges.some(edge => String(edge.context).endsWith('root_fqdn')), false);
});

test('events stay pages, payload anchors stay scoped, and v5 redirects stay put', () => {
  const events = result.symbols.find(symbol => symbol.id === 'references.websdk.voximplant.events');
  assert.equal(events.url, '/api-reference/websdk4/voximplant/events');
  const page = result.pages.get('voximplant/events.mdx');
  assert.match(page, /const<\/span>&#160;<span className="sdk-reference-token-member">Events/);
  assert.match(page, /### ACDStatusUpdated \[#acdstatusupdated\]/);
  assert.match(page, /id="acdstatusupdated-parameter-deferredstatus"/);
  const version = result.symbols.find(symbol => symbol.id === 'references.websdk.voximplant.version');
  assert.equal(version.url, '/api-reference/websdk4/voximplant/version');
  assert.equal(version.aliases.includes('/docs/references/websdk/voximplant#version'), true);
  assert.match(result.pages.get('voximplant/version.mdx'), /const<\/span>&#160;<span className="sdk-reference-token-member">version/);
  const calls = result.pages.get('voximplant/callevents.mdx');
  assert.match(calls, /sdk-reference-tag-deprecated">Deprecated/);
  assert.doesNotMatch(calls, /Deprecated:<\/span> true|Deprecated:\*\* true|<Warning>\s*true/);
  const changelog = result.pages.get('changelog.mdx');
  assert.match(changelog, /id="release-4-15-0-3039"/);
  assert.match(changelog, /## \[4\.15\.0-3039\]/);
  const relative = result.edges.filter(edge => edge.target === 'docs/references/websdk/voximplant/client#init');
  assert.equal(relative.length, 1);
  assert.equal(relative[0].status, 'resolved');
  assert.equal(relative[0].url, '/api-reference/websdk4/voximplant/client#init');
  assert.deepEqual(result.redirects, [
    { source: '/api-reference/websdk/voximplant/client', destination: '/api-reference/websdk4/voximplant/client' },
    { source: '/api-reference/websdk/voximplant/events', destination: '/api-reference/websdk4/voximplant/events' },
  ]);
  assert.equal(result.placement.beforeSlug, 'androidsdk');
  assert.deepEqual(result.placement.replaceSlugs, ['websdk4']);
  assert.equal(result.navigation.slug, 'websdk4');
  assert.equal(result.navigation.icon, undefined);
  const docs = fs.readFileSync(path.join(repo, 'fern/docs.yml'), 'utf8').replaceAll('\r\n', '\n');
  assert.match(docs, /source: \/api-reference\/websdk\n    destination: \/api-reference\/websdk5\/overview/);
  assert.match(docs, /source: \/api-reference\/websdk\/overview\n    destination: \/api-reference\/websdk5\/overview/);
  assert.match(docs, /source: \/api-reference\/websdk\/voximplant\/client\n    destination: \/api-reference\/websdk4\/voximplant\/client/);
  assert.match(docs, /source: \/api-reference\/websdk\/voximplant\/events\n    destination: \/api-reference\/websdk4\/voximplant\/events/);
  assert.match(docs, /slug: websdk5\n/);
  assert.match(docs, /slug: websdk4\n/);
});

test('Web SDK v4 pages compile and verified guides stay on websdk4', async () => {
  const overview = result.pages.get('overview.mdx');
  assert.match(overview, /\[Quickstart\]\(\/sdk\/web\/getting-started\)/);
  assert.match(overview, /\[Migration guide\]\(\/sdk\/migration-and-authorization\/web-sdk-migration-guide\)/);
  assert.doesNotMatch(overview, /\/api-reference\/websdk5\//);
  for (const [file, source] of result.pages) {
    await assert.doesNotReject(async () => compile({ value: source, path: file }), file);
  }
  assert.deepEqual(rewriteWeb4Guides({ symbols: result.symbols }), []);
});
