import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile } from '@mdx-js/mdx';

const read = relative => fs.readFileSync(new URL(relative, import.meta.url), 'utf8');
const report = JSON.parse(read('./report.json'));

test('each public release and original link occurrence is represented in the native changelogs', async () => {
  for (const page of report.pages) {
    const route = page.route.split('/')[2];
    const source = JSON.parse(read(`../../../${report.provenance[route].snapshot}`));
    const document = read(`../../../${page.path}`);
    const releases = source.content.slice(1);
    assert.equal(report.provenance[route].latest, releases[0].content[0].text);
    assert.equal(report.provenance[route].releases, releases.length);
    assert.equal(report.navigation[route].path, page.path.replace(/^fern\//, ''));
    for (const release of releases) assert.ok(document.includes(`## ${release.content[0].text}\n`));
    const tableCount = releases.flatMap(release => release.content).filter(block => block.kind === 'content_table').length;
    assert.equal([...document.matchAll(/^\|(?: --- \|)+$/gm)].length, tableCount);
    const sourceLinks = [...JSON.stringify(releases).matchAll(/\]\(/g)].length;
    const edges = report.edges.filter(edge => edge.from.startsWith(`${source.fqdn}.`));
    assert.equal(edges.length, sourceLinks);
    assert.ok(edges.every(edge => edge.status !== 'unresolved'));
    assert.doesNotMatch(document, /\]\(\/docs\/references\/|sdk-changelog:omitted/);
    await compile(document);
  }
});

test('changelog fixes use exact symbols and keep the historical unavailable signature in the audit', () => {
  const edge = word => report.edges.find(entry => entry.target.endsWith(word));
  assert.equal(edge('conference#reject').url, '/api-reference/androidsdk3/android/sdk/calls/conference#hangup');
  assert.ok(edge('conference#reject').reason);
  assert.equal(edge('localvideostream#').url, '/api-reference/androidsdk3/android/sdk/calls/localvideostream');
  assert.equal(edge('/logging/filelogger').url, '/api-reference/androidsdk3/android/sdk/logging/filelogger');
  assert.equal(edge('/logging/logging#loggers').url, '/api-reference/androidsdk3/android/sdk/logging/logging#loggers');
  const removedLogger = edge('/logging/logging#logger');
  assert.equal(removedLogger.url, null);
  assert.match(removedLogger.reason, /removed in Android SDK 3.4.0/);
  assert.equal(edge('localvideostream#processor').url, '/api-reference/androidsdk3/android/sdk/calls/localvideostream#processor');
  assert.equal(edge('/video/processor/videoframeprocessor').url, '/api-reference/androidsdk3/android/sdk/video/processor/videoframeprocessor');
  const camera = edge('changeresolution(to:)');
  const cameraSymbols = JSON.parse(read('../docc/reports/ios.json')).symbols;
  const overload = cameraSymbols.find(symbol => symbol.url === camera.url);
  assert.ok(overload.id.endsWith('/changeResolution(to:)-1vgil'));
  assert.ok(camera.reason.includes('VIQualityPreset'));
  const mute = edge('muteaudio(_:)');
  assert.equal(mute.url, null);
  assert.ok(mute.reason.includes('completion argument'));
  const ios = read('../../../fern/docs/pages/api-reference/sdk-changelogs/iossdk.mdx');
  assert.match(ios, /if the VICall\.muteAudio\(_:\) API is called/);
  const android = read('../../../fern/docs/pages/api-reference/sdk-changelogs/androidsdk3.mdx');
  assert.match(android, /deprecating Logging\.logger/);
  assert.doesNotMatch(android, /logging\/logging#logger\)/);
});
