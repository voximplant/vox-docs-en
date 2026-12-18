import { definePlatform } from '../contract.mjs';
import { sdkFolderIcon } from '../../voxdoc/icons.mjs';

const PUBLISHED_SHA256 = '5963bdbb94ae7e7cba1372a43efbcd7bafe158e7a775c3f5a14c05c124df4366';

/** Unwrap the public getDoc root. The pinned file stays the raw response. */
export function prepareTree(document) {
  if (document?.kind !== 'root' || document.fqdn !== 'references.reactnative-v2' || !Array.isArray(document.children)) {
    throw new Error('React Native v2 snapshot must be the public getDoc root');
  }
  const changelog = document.children.find(child => child.kind === 'changelog');
  const heading = changelog?.content?.[0]?.content?.[0]?.text;
  if (heading !== '2.0.0') throw new Error(`Expected published React Native changelog 2.0.0, found ${heading ?? 'none'}`);
  const serialized = JSON.stringify(document);
  if (serialized.includes('2.0.1')) throw new Error('React Native v2 snapshot contains unreleased 2.0.1');
  for (const node of walk(document)) {
    if (Array.isArray(node.attributes)) node.attributes = {};
  }
  return document.children;
}

function* walk(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) yield* walk(item);
    return;
  }
  yield node;
  for (const value of Object.values(node)) yield* walk(value);
}

function folderIcon(title) {
  const specific = {
    Call: 'fa-duotone fa-phone',
    Conference: 'fa-duotone fa-people-group',
    Video: 'fa-duotone fa-video',
    Audio: 'fa-duotone fa-volume',
    Stats: 'fa-duotone fa-chart-line',
  };
  return specific[title] || sdkFolderIcon(title);
}

export const platform = definePlatform({
  id: 'reactnative-v2',
  title: 'React Native SDK v2',
  reference: 'reactnative-v2',
  route: 'reactnative-v2',
  language: 'typescript',
  presentation: 'reviewed',
  kindIcons: true,
  folderIcon,
  l2Icons: {
    Overview: 'fa-duotone fa-list-check',
    Calls: 'fa-duotone fa-phone',
    Core: 'fa-duotone fa-cube',
    Shared: 'fa-duotone fa-layer-group',
    Changelog: 'fa-duotone fa-list-timeline',
  },
  // No Web quickstart and no copied migration guide.
  overviewLinks: [],
  moduleGroupLabel: 'Modules',
  repository: 'https://github.com/voximplant/react-native-voximplant',
  revision: '2958d4539bcc721e3572e476a3918b3cd3f4d6f6',
  publicTag: 'v2.0.0',
  version: '2.0.0',
  sourcePath: 'https://voximplant.com/api/v2/getDoc?fqdn=references.reactnative-v2',
  snapshot: 'scripts/sdk-reference/platforms/reactnative-v2/input.json',
  sha256: PUBLISHED_SHA256,
  report: 'voxdoc/reports/reactnative-v2.json',
  placement: { beforeSlug: 'fluttersdk', replaceSlugs: ['reactnative-v2'] },
  // The published changelog is the single undated heading 2.0.0.
  releaseAnchors: true,
  prepareTree,
});
