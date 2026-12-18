import { definePlatform } from '../contract.mjs';
import { sdkFolderIcon } from '../../voxdoc/icons.mjs';
import { prepareFlutterSnapshot } from './normalize-flutter.mjs';
import { createDartRenderer, dartLegacyAnchor, dartParameterFlags } from './dart-signature.mjs';
import { dartChangelogHeading } from './dart-changelog.mjs';

const PUBLISHED_SHA256 = '632eafbacb796b4f5431ab2cc91cd011a6c6a3ff7cfa99caef82d93330c5fbe4';

export function prepareTree(document) {
  return prepareFlutterSnapshot(document).tree;
}

export function aliases(document) {
  return prepareFlutterSnapshot(document).aliases;
}

function folderIcon(title) {
  const specific = {
    Call: 'fa-duotone fa-phone',
    Client: 'fa-duotone fa-cube',
    Hardware: 'fa-duotone fa-microphone',
    Messaging: 'fa-duotone fa-messages',
  };
  return specific[title] || sdkFolderIcon(title);
}

function renderer(env) {
  return createDartRenderer(env);
}

export const hooks = {
  callableSignature(node, env) {
    return renderer(env).callableSignature(node);
  },
  propertySignature(node, env) {
    return renderer(env).propertySignature(node);
  },
  typeDeclaration(node, env) {
    return renderer(env).typeDeclaration(node);
  },
  requirementLabel(parameter) {
    return dartParameterFlags(parameter).optional ? 'Optional' : '';
  },
  parameterTags: true,
  typedefParameters: true,
  changelogHeading: dartChangelogHeading,
  legacyAnchor: dartLegacyAnchor,
};

export const platform = definePlatform({
  id: 'flutter',
  title: 'Flutter SDK 3.17.0',
  reference: 'fluttersdk',
  route: 'fluttersdk',
  language: 'dart',
  presentation: 'reviewed',
  kindIcons: true,
  folderIcon,
  l2Icons: {
    Overview: 'fa-duotone fa-list-check',
    Call: 'fa-duotone fa-phone',
    Client: 'fa-duotone fa-cube',
    Hardware: 'fa-duotone fa-microphone',
    Messaging: 'fa-duotone fa-messages',
    Changelog: 'fa-duotone fa-list-timeline',
  },
  // No Flutter quickstart in this tree. The changelog stays in the page index.
  overviewLinks: [],
  hooks,
  repository: 'https://github.com/voximplant/flutter_voximplant',
  revision: '3.17.0',
  version: '3.17.0',
  sourcePath: 'https://voximplant.com/api/v2/getDoc?fqdn=references.fluttersdk',
  snapshot: 'scripts/sdk-reference/platforms/flutter/input.json',
  sha256: PUBLISHED_SHA256,
  report: 'voxdoc/reports/flutter.json',
  provenanceNote: `Pinned to the published getDoc snapshot for Flutter SDK 3.17.0 (SHA-256 ${PUBLISHED_SHA256}). A later 3.18.0 source tree was not used.`,
  // The existing fluttersdk section stays in the current group. A missing
  // section lands immediately before legacy Web SDK v4.
  placement: { beforeSlug: 'websdk4', replaceSlugs: ['fluttersdk'] },
  prepareTree,
  aliases,
});
