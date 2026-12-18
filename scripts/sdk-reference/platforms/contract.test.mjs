import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { definePlatform } from './contract.mjs';
import { registeredPlatforms } from './registry.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

const base = {
  id: 'example',
  title: 'Example SDK',
  reference: 'example',
  route: 'example',
  language: 'typescript',
  presentation: 'reviewed',
  kindIcons: true,
  repository: 'https://example.test/sdk',
  revision: 'abc',
  sourcePath: 'https://example.test/getDoc',
  snapshot: 'scripts/sdk-reference/platforms/example/input.json',
  report: 'voxdoc/reports/example.json',
  placement: { beforeSlug: 'legacy', replaceSlugs: ['example'] },
  overviewLinks: [],
};

test('definePlatform rejects replacing another route or omitting the quickstart decision', () => {
  assert.throws(() => definePlatform({ ...base, placement: { beforeSlug: 'legacy', replaceSlugs: ['other'] } }), /cannot replace/);
  assert.throws(() => definePlatform({ ...base, overviewLinks: undefined }), /overviewLinks/);
  assert.throws(() => definePlatform({ ...base, presentation: 'reviewed', kindIcons: false }), /kindIcons/);
  const published = definePlatform({ ...base, presentation: 'published', kindIcons: false, overviewLinks: ['[Guide](/example)'] });
  assert.equal(published.route, 'example');
});

test('registered platforms are the only drop-in modules and keep their own routes', () => {
  const directories = fs.readdirSync(here, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && fs.existsSync(path.join(here, entry.name, 'platform.mjs')))
    .map(entry => entry.name);
  assert.deepEqual([...registeredPlatforms.map(platform => platform.id)].sort(), [...directories].sort());
  const routes = registeredPlatforms.map(platform => platform.route);
  assert.deepEqual(routes, ['androidsdk', 'fluttersdk', 'iossdk2', 'reactnative', 'reactnative-v2', 'websdk4']);
  for (const platform of registeredPlatforms) {
    assert.deepEqual(platform.placement.replaceSlugs, [platform.route]);
    assert.notEqual(platform.placement.beforeSlug, platform.route);
  }
});
