import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { definePlatform } from '../contract.mjs';
import { markdownLinks } from '../../voxdoc/render.mjs';
import { LANGUAGE_DECISION, collectTypeSemantics, projectJavaTypes } from './normalize.mjs';
import { rewriteAndroidGuides } from './guides.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const changelogPath = path.join(here, 'input/changelog.json');
const policy = JSON.parse(fs.readFileSync(path.join(here, 'link-policy.json'), 'utf8'));
const PUBLISHED_SHA256 = '5e99b621fa5a10b955bcaf97308120792ec88f837f20e900d39bce0ee0bad4ad';
const CHANGELOG_SHA256 = '5475ff722ba782fcdeeb5f7b6c07c76d06960d847647b9bf67a5517a273efb89';

function firstHeader(content) {
  for (const block of content || []) {
    if (block?.kind === 'content_header' && block.text) return String(block.text).trim();
    const nested = firstHeader(block?.content);
    if (nested) return nested;
  }
  return '';
}

function rewritePolicy(text) {
  const source = text.replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)');
  const edits = [];
  for (const link of markdownLinks(source)) {
    if (policy.omissions.some(item => item.target === link.target)) {
      edits.push({ start: link.index, end: link.end + 1, value: link.label });
      continue;
    }
    const correction = policy.corrections.find(item => item.target === link.target && (item.label == null || item.label === link.label));
    if (!correction || correction.kind === 'site') continue;
    edits.push({ start: link.start, end: link.start + link.target.length, value: correction.replacement });
  }
  let next = source;
  for (const edit of edits.sort((left, right) => right.start - left.start)) {
    next = next.slice(0, edit.start) + edit.value + next.slice(edit.end);
  }
  return next;
}

function applyLinkPolicy(node) {
  if (Array.isArray(node)) {
    for (let index = 0; index < node.length; index += 1) {
      if (typeof node[index] === 'string') node[index] = rewritePolicy(node[index]);
      else applyLinkPolicy(node[index]);
    }
    return;
  }
  if (!node || typeof node !== 'object') return;
  for (const [key, value] of Object.entries(node)) {
    if (key === 'fqdn' || key === 'root_fqdn') continue;
    if (typeof value === 'string') node[key] = rewritePolicy(value);
    else applyLinkPolicy(value);
  }
}

/** Unwrap the published getDoc root and project Java type strings. The pinned file stays raw. */
export function prepareTree(document) {
  if (document?.kind !== 'root' || document.fqdn !== 'references.androidsdk' || !Array.isArray(document.children)) {
    throw new Error('Android v2 snapshot must be the published getDoc root');
  }
  const changelog = document.children.find(child => child.kind === 'changelog');
  const pinned = JSON.parse(fs.readFileSync(changelogPath, 'utf8').replace(/^\uFEFF/, ''));
  if (!changelog || JSON.stringify(changelog.content) !== JSON.stringify(pinned.content)) {
    throw new Error('Embedded Android v2 changelog does not match the pinned changelog snapshot');
  }
  const heading = firstHeader(changelog.content);
  if (heading !== '2.46.0') throw new Error(`Expected published Android v2 changelog 2.46.0, found ${heading || 'none'}`);
  const clone = JSON.parse(JSON.stringify(document));
  projectJavaTypes(clone);
  applyLinkPolicy(clone);
  return clone.children;
}

const resolvedReferences = Object.fromEntries(policy.corrections.filter(item => item.kind === 'site').map(item => [
  item.target,
  { url: item.replacement, reason: item.reason },
]));

export const platform = definePlatform({
  id: 'androidsdk',
  title: 'Android SDK v2',
  reference: 'androidsdk',
  route: 'androidsdk',
  language: 'java',
  presentation: 'reviewed',
  kindIcons: true,
  titleAliasMatchesAnchor: true,
  // Legacy Java is the accessible primary. Kotlin stays in the raw snapshot
  // and in typeSemantics. Visual pills and kind icons are the reviewed
  // presentation, not a second language.
  languageDecision: LANGUAGE_DECISION,
  l2Icons: {
    Overview: 'fa-duotone fa-list-check',
    call: 'fa-duotone fa-phone',
    client: 'fa-duotone fa-user',
    hardware: 'fa-duotone fa-sliders',
    messaging: 'fa-duotone fa-messages',
    Changelog: 'fa-duotone fa-list-timeline',
  },
  overviewLinks: [
    '[Quickstart](/sdk/android/getting-started)',
    '[Migration guide](/sdk/migration-and-authorization/android-migration-guide)',
  ],
  moduleGroupLabel: 'Modules',
  repository: 'https://voximplant.com/api/v2/getDoc?fqdn=references.androidsdk',
  revision: '2.46.0',
  publicTag: '2.46.0',
  version: '2.46.0',
  sourcePath: 'https://voximplant.com/api/v2/getDoc?fqdn=references.androidsdk',
  snapshot: 'scripts/sdk-reference/platforms/androidsdk/input/references.androidsdk.json',
  sha256: PUBLISHED_SHA256,
  report: 'platforms/androidsdk/reports/androidsdk.json',
  placement: { beforeSlug: 'reactnative', replaceSlugs: ['androidsdk'] },
  releaseAnchors: true,
  sourceAliasCorrections: [{ id: 'references.androidsdk', alias: '/api-reference/androidsdk' }],
  resolvedReferences,
  prepareTree,
  redirects: () => [{ source: '/api-reference/androidsdk', destination: '/api-reference/androidsdk/overview' }],
  rewriteGuides: rewriteAndroidGuides,
  manifestExtras(source) {
    return {
      separateFrom: 'androidsdk3',
      languageDecision: LANGUAGE_DECISION,
      changelogSha256: CHANGELOG_SHA256,
      retrievedOn: '2026-12-10',
      revisionMeaning: 'Published getDoc version. The Android v2 artifact does not include a git revision.',
      ...collectTypeSemantics(source),
    };
  },
});
