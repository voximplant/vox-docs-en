import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createResolver } from '../../lib/links.mjs';
import { rewriteMarkdownLinks } from '../../voxdoc/generate.mjs';
import { platform } from './platform.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../../..');

export const WEB4_GUIDE_FILES = [
  'fern/docs/pages/getting-started/platform/web.mdx',
  'fern/docs/pages/guides/getting-started/calling-options/web-mobile.mdx',
  'fern/docs/pages/guides/telephony/call-recording.mdx',
  'fern/docs/pages/guides/telephony/call-transfers.mdx',
  'fern/docs/pages/platform/sdks/authorization-onetimekey.mdx',
  'fern/docs/pages/platform/sdks/authorization-tokens.mdx',
  'fern/docs/pages/platform/sdks/logs-web.mdx',
  'fern/docs/pages/platform/sdks/screen-sharing.mdx',
  'fern/docs/pages/platform/sdks/web-sdk-migration-guide.mdx',
  'fern/docs/pages/platform/voxengine/custom-data.mdx',
];

function isLegacyWeb4Target(target) {
  return /^https?:\/\/(?:www\.)?voximplant\.com\/docs\/references\/websdk(?:[/#?]|$)/i.test(target);
}

function isPointWeb4Target(target) {
  return target.startsWith('/api-reference/websdk/') && target !== '/api-reference/websdk/overview';
}

export function createWeb4GuideResolver(symbols) {
  const resolver = createResolver(symbols, {
    caseInsensitiveAliases: true,
    legacyReferencePrefixes: ['/docs/references/websdk'],
  });
  return target => {
    if (!isLegacyWeb4Target(target) && !isPointWeb4Target(target)) return target;
    const lookup = isPointWeb4Target(target)
      ? target.replace('/api-reference/websdk/', '/docs/references/websdk/')
      : target;
    const url = resolver.resolve(lookup, 'web4-guide', 'guide');
    const edge = resolver.edges.at(-1);
    if (edge.status !== 'resolved' || !url.startsWith('/api-reference/websdk4')) {
      throw new Error(`Unverified Web v4 guide target ${target} -> ${url} (${edge.status}${edge.reason ? `, ${edge.reason}` : ''})`);
    }
    return url;
  };
}

export function rewriteWeb4Guide(text, resolve) {
  const rewritten = rewriteMarkdownLinks(text, target => resolve(target));
  return rewritten.replace(/window\.open\("(\/api-reference\/websdk\/[^"]+)"/g, (match, target) => {
    if (target === '/api-reference/websdk/overview') return match;
    return `window.open("${resolve(target)}"`;
  });
}

export function rewriteWeb4Guides({ write = false, symbols } = {}) {
  const reportPath = path.join(repo, 'scripts/sdk-reference', platform.report);
  const report = symbols ? null : JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  const resolve = createWeb4GuideResolver(symbols ?? report.symbols);
  const changes = [];
  for (const relative of WEB4_GUIDE_FILES) {
    const file = path.join(repo, relative);
    if (!fs.existsSync(file)) continue;
    const original = fs.readFileSync(file, 'utf8');
    const next = rewriteWeb4Guide(original, resolve);
    if (next !== original) changes.push(relative);
    if (write && next !== original) fs.writeFileSync(file, next);
  }
  return changes;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const changes = rewriteWeb4Guides({ write: process.argv.includes('--write') });
  console.log(changes.length ? changes.join('\n') : 'Web v4 guide links already match verified routes.');
}
