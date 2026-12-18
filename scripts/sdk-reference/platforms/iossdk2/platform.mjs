import fs from 'node:fs';
import { definePlatform } from '../contract.mjs';
import { sdkFolderIcon } from '../../voxdoc/icons.mjs';

const PUBLISHED_SHA256 = 'b77eaaf6609f3ba3de9f17335486858af928372677ce10202ca988cd289fd642';
const FOLDER_LABELS = { call: 'Call', client: 'Client', hardware: 'Hardware', messaging: 'Messaging' };

/**
 * Two Swift case keywords are corrupted in the published snapshot.
 * The identifiers match the Objective-C constants; only the keyword is repaired.
 */
const CASE_REPAIRS = {
  'code connectivityCheckFailed': {
    displayed: 'case connectivityCheckFailed',
    reason: 'The published Swift text uses code instead of case. The identifier matches VIConnectivityErrorCodeConnectivityCheckFailed.',
  },
  'csae _90': {
    displayed: 'case _90',
    reason: 'The published Swift text uses csae instead of case. The identifier matches VIRotation_90.',
  },
};

/**
 * 2.52.0 deprecated these selectors and 2.53.0 removed them.
 * connectTo: is a different API, so the historical links are not retargeted.
 */
export const removedLinkTargets = [
  '/docs/references/iossdk/client/viclient#connect',
  '/docs/references/iossdk/client/viclient#connectwithconnectivitycheckgateways',
];

const sourceAliasCorrections = JSON.parse(fs.readFileSync(new URL('./aliases.json', import.meta.url), 'utf8'));

function isBilingual(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length > 0 && keys.every(key => key === 'objc' || key === 'swift');
}

function pick(value, language) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(item => pick(item, language)).filter(Boolean).join(' | ');
  if (!isBilingual(value)) return '';
  if (language === 'objc') return value.objc || (!Object.hasOwn(value, 'objc') ? value.swift || '' : '');
  return value.swift || (!Object.hasOwn(value, 'swift') ? value.objc || '' : '');
}

function asList(value, language) {
  if (value == null) return undefined;
  const items = Array.isArray(value) ? value : [value];
  return items.map(item => pick(item, language)).filter(Boolean);
}

export function displayLanguage(node) {
  if (node.attributes?.swift === false) return 'objc';
  if (node.kind === 'method' && typeof node.title === 'string' && node.title.endsWith(':')) return 'objc';
  return 'swift';
}

function aliasNames(node) {
  if (isBilingual(node.title)) return [node.title.swift, node.title.objc].filter(Boolean);
  if (typeof node.title === 'string') return [node.title];
  return [];
}

function normalizeNode(node) {
  const language = displayLanguage(node);
  let title = pick(node.title, language);
  let aliasTitles = aliasNames(node);
  if (node.kind === 'const') {
    const source = node.title?.swift;
    const repair = CASE_REPAIRS[source];
    const displayed = repair?.displayed || source;
    if (!displayed?.startsWith('case ')) throw new Error(`Unexpected Swift case text at ${node.fqdn}: ${source}`);
    title = displayed.slice('case '.length);
    aliasTitles = [node.title?.objc, title].filter(Boolean);
  } else if (node.kind === 'method' && language === 'swift' && typeof node.title === 'string') {
    title = `${node.title}()`;
  } else if (node.kind === 'ref_folder' && FOLDER_LABELS[title]) {
    title = FOLDER_LABELS[title];
  } else if (node.kind === 'changelog') {
    title = 'Changelog';
  }
  const attributes = { ...(node.attributes || {}) };
  if (language === 'objc' && node.kind === 'method') attributes.displayLanguage = 'objc';
  const next = {
    ...node,
    title,
    description: pick(node.description, language),
    attributes,
    aliasTitles,
    children: (node.children || []).map(normalizeNode),
  };
  if (node.returns) next.returns = asList(node.returns, language);
  if (node.types) next.types = asList(node.types, language);
  if (node.params) {
    next.params = node.params.map(parameter => ({
      ...parameter,
      description: pick(parameter.description, language),
      types: asList(parameter.types, language),
    }));
  }
  return next;
}

function normalizeLinks(value) {
  if (typeof value === 'string') {
    return value
      .replace(/\[\[([^\]]+)\]\]\(([^)\s]+)(\s+[^)]*)?\)/g, '[$1]($2$3)')
      .replace(/\]\(docs\/references\//g, '](/docs/references/')
      .replace(/\]\(\/blog\//g, '](https://voximplant.com/blog/')
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, label, target) => (
        removedLinkTargets.includes(target) ? label : whole
      ));
  }
  if (Array.isArray(value)) return value.map(normalizeLinks);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, normalizeLinks(entry)]));
  }
  return value;
}

function releaseHeadings(changelog) {
  const headings = [];
  for (const block of changelog.content || []) {
    if (block.kind !== 'content_block') continue;
    const header = (block.content || []).find(item => item.kind === 'content_header');
    if (header?.text) headings.push(header.text);
  }
  return headings;
}

/** Unwrap the published getDoc root into the shared VoxDoc array. */
export function prepareTree(document) {
  if (document?.kind !== 'root' || document.fqdn !== 'references.iossdk' || !Array.isArray(document.children)) {
    throw new Error('iOS SDK v2 snapshot must be the public references.iossdk root');
  }
  const messaging = document.children.find(child => child.fqdn === 'references.iossdk.messaging');
  if (!messaging) throw new Error('iOS SDK v2 snapshot is missing Messaging');
  const changelog = document.children.find(child => child.kind === 'changelog');
  const headings = releaseHeadings(changelog || {});
  if (headings[0] !== '2.60.0') throw new Error(`Expected published iOS SDK changelog 2.60.0, found ${headings[0] ?? 'none'}`);
  const children = document.children.map(node => normalizeLinks(normalizeNode(node)));
  const logs = children.filter(child => child.kind === 'changelog');
  const rest = children.filter(child => child.kind !== 'changelog');
  return [...rest, ...logs];
}

function folderIcon(title) {
  const specific = {
    Call: 'fa-duotone fa-phone',
    Client: 'fa-duotone fa-user',
    Hardware: 'fa-duotone fa-microchip',
    Messaging: 'fa-duotone fa-comments',
  };
  return specific[title] || sdkFolderIcon(title);
}

export const platform = definePlatform({
  id: 'iossdk2',
  title: 'iOS SDK v2',
  reference: 'iossdk',
  route: 'iossdk2',
  language: 'swift',
  presentation: 'reviewed',
  kindIcons: true,
  extraKinds: ['protocol'],
  symbolIcons: { protocol: './docs/assets/sdk-icons/interface.svg' },
  folderIcon,
  l2Icons: {
    Overview: 'fa-duotone fa-list-check',
    Call: 'fa-duotone fa-phone',
    Client: 'fa-duotone fa-user',
    Hardware: 'fa-duotone fa-microchip',
    Messaging: 'fa-duotone fa-comments',
    Changelog: 'fa-duotone fa-list-timeline',
  },
  overviewLinks: ['[Quickstart](/sdk/i-os-and-mac-os/getting-started)'],
  moduleGroupLabel: 'Modules',
  // The published getDoc artifact has no confirmed git revision.
  repository: 'https://voximplant.com/api/v2/getDoc?fqdn=references.iossdk',
  revision: PUBLISHED_SHA256,
  version: '2.60.0',
  sourcePath: 'https://voximplant.com/api/v2/getDoc?fqdn=references.iossdk',
  snapshot: 'scripts/sdk-reference/platforms/iossdk2/input.json',
  sha256: PUBLISHED_SHA256,
  report: 'voxdoc/reports/iossdk2.json',
  // Undated release headings stay as written. The anchor is release-<version>.
  releaseAnchors: true,
  // Legacy order is Web v4, Android v2, iOS v2, React Native v1.
  // beforeSlug must not be iossdk: that route is iOS SDK v3 in the current group.
  placement: { beforeSlug: 'reactnative', replaceSlugs: ['iossdk2'] },
  sourceAliasCorrections,
  prepareTree,
});
