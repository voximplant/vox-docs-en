import { definePlatform } from '../contract.mjs';
import { sdkFolderIcon } from '../../voxdoc/icons.mjs';

const PUBLISHED_SHA256 = '6b8b16af4f663919beb0915392de76d7cddff72fd0d7b67a4c930052593124f4';

function* walk(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) yield* walk(item);
    return;
  }
  yield node;
  for (const value of Object.values(node)) yield* walk(value);
}

/** Unwrap the public getDoc root. The pinned file stays the raw response. */
export function prepareTree(document) {
  if (document?.kind !== 'root' || document.fqdn !== 'references.reactnative' || !Array.isArray(document.children)) {
    throw new Error('React Native snapshot must be the public getDoc root');
  }
  const changelog = document.children.find(child => child.kind === 'changelog');
  const headings = [];
  for (const node of walk(changelog)) {
    if (node.kind === 'content_header') headings.push(node.text);
  }
  if (headings.length !== 56 || headings[0] !== '1.45.0' || headings.at(-1) !== '0.2.1') {
    throw new Error(`Expected React Native changelog 1.45.0 … 0.2.1, found ${headings[0] ?? 'none'} … ${headings.at(-1) ?? 'none'} (${headings.length})`);
  }
  if (headings.some(text => /\d{4}-\d{2}-\d{2}|T\d{2}:/.test(String(text)))) {
    throw new Error('React Native changelog headings are version strings');
  }
  for (const node of walk(document)) {
    const platform = node.attributes?.platform;
    if (platform && typeof platform === 'object' && !Array.isArray(platform)) {
      for (const key of ['android', 'ios']) {
        if (Object.prototype.hasOwnProperty.call(platform, key) && platform[key] !== '') {
          throw new Error(`React Native platform limit must be a flag, found ${key}=${JSON.stringify(platform[key])}`);
        }
      }
    }
    if (Array.isArray(node.attributes)) node.attributes = {};
  }
  return document.children;
}

function folderIcon(title) {
  const specific = {
    Hardware: 'fa-duotone fa-headphones',
    Messaging: 'fa-duotone fa-messages',
  };
  return specific[title] || sdkFolderIcon(title);
}

export const platform = definePlatform({
  id: 'reactnative',
  title: 'React Native SDK v1',
  reference: 'reactnative',
  route: 'reactnative',
  language: 'typescript',
  presentation: 'reviewed',
  kindIcons: true,
  folderIcon,
  l2Icons: {
    Overview: 'fa-duotone fa-list-check',
    Voximplant: 'fa-duotone fa-cube',
    Changelog: 'fa-duotone fa-list-timeline',
  },
  // `events` is not a TypeScript keyword. Render it as a keyword span without teaching the shared tokenizer.
  declarationKeywords: { events: 'events' },
  symbolIcons: { events: 'fa-duotone fa-bolt' },
  // Keep event catalogs as pages. Their constants stay heading anchors.
  extraKinds: ['events'],
  // Undated release headings stay as written. The anchor is the shared
  // release-<version> id; do not invent a date.
  releaseAnchors: true,
  // Event payload fields are parameters with kind `prop`. They still need anchors.
  parameterKinds: ['prop'],
  // Published folder pages link child symbols as fragments, for example Voximplant#getinstance.
  containerFragmentAliases: true,
  overviewLinks: [],
  moduleGroupLabel: 'Modules',
  repository: 'https://github.com/voximplant/react-native-voximplant',
  revision: '639b58df600cb19290c455f06298f8c8128cc9ce',
  publicTag: 'v1.45.0',
  version: '1.45.0',
  sourcePath: 'https://voximplant.com/api/v2/getDoc?fqdn=references.reactnative',
  snapshot: 'scripts/sdk-reference/platforms/reactnative/input.json',
  sha256: PUBLISHED_SHA256,
  report: 'voxdoc/reports/reactnative.json',
  placement: { beforeSlug: 'fluttersdk', replaceSlugs: ['reactnative'] },
  prepareTree,
});
