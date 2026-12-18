import fs from 'node:fs';
import path from 'node:path';
import { markdownLinks } from '../../voxdoc/render.mjs';
import { createResolver } from '../../lib/links.mjs';

/** Authored guides whose Android v2 reference links are in scope. Android v3 links stay put. */
export const GUIDE_FILES = [
  'fern/docs/pages/platform/sdks/sdk-statistics.mdx',
  'fern/docs/pages/platform/sdks/screen-sharing.mdx',
  'fern/docs/pages/platform/sdks/push-notifications-android.mdx',
  'fern/docs/pages/platform/sdks/logs-android.mdx',
  'fern/docs/pages/platform/sdks/custom-video-sources.mdx',
  'fern/docs/pages/platform/sdks/android-migration-guide.mdx',
];

function normalize(value) {
  let text = String(value || '').trim().replaceAll('&amp;', '&');
  text = text.replace(/^https?:\/\/(?:www\.)?voximplant\.com(?=\/docs\/)/i, '');
  return text.replace(/\/(?=#|$)/, '');
}

export function isAndroidV2Target(target) {
  const key = normalize(target);
  return key === '/docs/references/androidsdk'
    || key.startsWith('/docs/references/androidsdk/')
    || key === '/api-reference/androidsdk'
    || key.startsWith('/api-reference/androidsdk/');
}

function fenceRanges(text) {
  const ranges = [];
  const pattern = /^```[\s\S]*?^```[ \t]*$/gm;
  for (const match of text.matchAll(pattern)) ranges.push([match.index, match.index + match[0].length]);
  return ranges;
}

function inside(ranges, index) {
  return ranges.some(([start, end]) => index >= start && index < end);
}

export function rewriteGuide(text, resolve) {
  const ranges = fenceRanges(text);
  const edits = [];
  const unresolved = [];
  for (const link of markdownLinks(text)) {
    if (inside(ranges, link.index) || !isAndroidV2Target(link.target)) continue;
    const resolved = resolve(link.target);
    if (!resolved?.ok) {
      unresolved.push(link.target);
      continue;
    }
    if (!resolved.url || resolved.url === link.target) continue;
    edits.push({ start: link.start, end: link.end, value: resolved.url, from: link.target });
  }
  let next = text;
  for (const edit of edits.sort((left, right) => right.start - left.start)) {
    next = next.slice(0, edit.start) + edit.value + next.slice(edit.end);
  }
  next = next.replaceAll('](/api-reference/androidsdk/overview){/* TODO: unmapped link */}', '](/api-reference/androidsdk/overview)');
  next = next.replaceAll('](/api-reference/androidsdk){/* TODO: unmapped link */}', '](/api-reference/androidsdk/overview)');
  return { text: next, rewrites: edits.length, unresolved: [...new Set(unresolved)] };
}

export function rewriteGuides(repo, resolve) {
  const files = new Map();
  const changes = [];
  const unresolved = [];
  for (const relative of GUIDE_FILES) {
    const file = path.join(repo, relative);
    if (!fs.existsSync(file)) continue;
    const original = fs.readFileSync(file, 'utf8');
    const result = rewriteGuide(original.replaceAll('\r\n', '\n'), resolve);
    if (result.text !== original.replaceAll('\r\n', '\n')) {
      files.set(file, result.text.endsWith('\n') ? result.text : `${result.text}\n`);
      changes.push({ file: relative, rewrites: result.rewrites });
    }
    for (const target of result.unresolved) unresolved.push({ file: relative, target });
  }
  return { files, changes, unresolved };
}

/** Rewrite authored Android v2 guide links. Uses its own resolver so a guide miss is not an SDK edge. */
export function rewriteAndroidGuides(repo, symbols, { check = false } = {}) {
  const resolver = createResolver(symbols, {
    caseInsensitiveAliases: true,
    legacyReferencePrefixes: ['/docs/references/androidsdk'],
  });
  const result = rewriteGuides(repo, target => {
    const url = resolver.resolve(target);
    const edge = resolver.edges.at(-1);
    if (edge?.status === 'resolved' && url) return { ok: true, url };
    if (url === target) return { ok: true, url };
    return { ok: false };
  });
  if (result.unresolved.length) {
    throw new Error(`Unresolved Android v2 guide links: ${result.unresolved.map(item => `${item.file} ${item.target}`).join('; ')}`);
  }
  for (const [file, text] of result.files) {
    const relative = path.relative(repo, file);
    if (check) {
      const current = fs.readFileSync(file, 'utf8');
      if (current !== text) throw new Error(`Android v2 guide is stale: ${relative}`);
    } else fs.writeFileSync(file, text);
  }
  return result;
}
