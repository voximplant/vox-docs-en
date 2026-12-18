import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';

const feeds = {
  'management-api': {
    project: 'sites/http-api-doc',
    input: 'scripts/management-api/legacy/input.json',
  },
  'sdk-web-v5': {
    project: 'voximplant-core/websdk',
    input: 'scripts/sdk-reference/voxdoc/input/web.json',
  },
};
const webSource = 'scripts/sdk-reference/voxdoc/input/web-source.json';
const webReport = 'scripts/sdk-reference/voxdoc/reports/web.json';
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function assertWebRoutes(previousReport) {
  const redirects = new Set(
    (YAML.parse(fs.readFileSync('fern/docs.yml', 'utf8')).redirects ?? []).map(redirect => redirect.source),
  );
  const current = new Set(readJson(webReport).symbols.map(symbol => symbol.url.split('#')[0]));
  const missing = new Set(readJson(previousReport).symbols
    .map(symbol => symbol.url.split('#')[0])
    .filter(route => !current.has(route) && !redirects.has(route)));
  if (missing.size) throw new Error('Removed Web SDK routes need redirects:\n' + [...missing].join('\n'));
}

function prepare(source, inbox) {
  if (!Object.hasOwn(feeds, source)) throw new Error('Unknown reference source');
  const feed = feeds[source];
  const manifest = readJson(path.join(inbox, 'manifest.json'));
  const snapshot = path.join(inbox, 'snapshot.json');
  const bytes = fs.readFileSync(snapshot);
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (manifest.source !== source || manifest.project !== feed.project ||
      typeof manifest.source_sha !== 'string' || !/^[a-f0-9]{40}$/.test(manifest.source_sha) ||
      !Number.isSafeInteger(manifest.pipeline_iid) || manifest.pipeline_iid < 1 || manifest.sha256 !== digest) {
    throw new Error('Invalid snapshot provenance or checksum');
  }
  if (source === 'sdk-web-v5') {
    const previous = readJson(webSource);
    if (typeof manifest.version !== 'string' || !/^5\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(manifest.version)) {
      throw new Error('Expected stable Web SDK v5');
    }
    if (previous.version.localeCompare(manifest.version, 'en', { numeric: true }) > 0) {
      throw new Error(`Web SDK rollback from ${previous.version} to ${manifest.version} requires a PR`);
    }
    if ((previous.pipeline_iid ?? 0) > manifest.pipeline_iid) throw new Error('Outdated Web SDK pipeline');
    if (bytes.equals(fs.readFileSync(feed.input)) && previous.version === manifest.version) return;
    fs.writeFileSync(feed.input, bytes);
    fs.writeFileSync(webSource, JSON.stringify({
      revision: manifest.source_sha,
      version: manifest.version,
      pipeline_iid: manifest.pipeline_iid,
    }, null, 2) + '\n');
  }
}

const [action, ...args] = process.argv.slice(2);
if (action === 'prepare') prepare(...args);
else if (action === 'check-web-routes') assertWebRoutes(...args);
else throw new Error('Unknown reference import operation');
