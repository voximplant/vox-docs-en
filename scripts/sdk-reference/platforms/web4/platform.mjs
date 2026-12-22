import { definePlatform } from '../contract.mjs';
import { sdkFolderIcon } from '../../voxdoc/icons.mjs';

const PUBLISHED_SHA256 = 'f58182a21e003327e7c9f643416946257e1539f0630d10c12960e6554435a958';

const POINT_REDIRECTS = [
  ['/api-reference/websdk/voximplant/client', '/api-reference/websdk4/voximplant/client'],
  ['/api-reference/websdk/voximplant/events', '/api-reference/websdk4/voximplant/events'],
];

/** Unwrap the published getDoc root. The pinned file stays the raw response. */
export function prepareTree(document) {
  if (document?.kind !== 'root' || document.fqdn !== 'references.websdk' || !Array.isArray(document.children)) {
    throw new Error('Web SDK v4 snapshot must be the published references.websdk root');
  }
  const changelog = document.children.find(child => child.kind === 'changelog');
  const heading = firstReleaseHeading(changelog);
  if (!heading.includes('[4.15.0-3039]')) throw new Error(`Expected published Web SDK changelog 4.15.0-3039, found ${heading.slice(0, 80) || 'none'}`);
  for (const node of walk(document)) {
    if (Array.isArray(node.attributes)) node.attributes = {};
  }
  return document.children;
}

function firstReleaseHeading(changelog) {
  for (const block of changelog?.content || []) {
    for (const item of block.content || []) {
      if (item.kind === 'content_text' && typeof item.text === 'string') return item.text;
    }
  }
  return '';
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
  if (title === 'Hardware') return 'fa-duotone fa-microphone';
  if (title === 'Messaging') return 'fa-duotone fa-comments';
  if (title === 'EventHandlers') return 'fa-duotone fa-bolt';
  return sdkFolderIcon(title);
}

function redirects(model) {
  return POINT_REDIRECTS.map(([source, destination]) => {
    if (source === '/api-reference/websdk' || source === '/api-reference/websdk/overview' || source.includes('*')) {
      throw new Error(`Forbidden Web v4 redirect ${source}`);
    }
    if (!model.records.some(record => record.isPage && record.url === destination)) {
      throw new Error(`Web v4 redirect has no page: ${destination}`);
    }
    return { source, destination };
  });
}

export const platform = definePlatform({
  id: 'web4',
  title: 'Web SDK v4',
  reference: 'websdk',
  route: 'websdk4',
  language: 'typescript',
  presentation: 'reviewed',
  kindIcons: true,
  folderIcon,
  l2Icons: {
    Overview: 'fa-duotone fa-list-check',
    VoxImplant: 'fa-duotone fa-cube',
    Changelog: 'fa-duotone fa-list-timeline',
  },
  overviewLinks: [
    '[Quickstart](/sdk/web/getting-started)',
    '[Migration guide](/sdk/migration-and-authorization/web-sdk-migration-guide)',
    '[Changelog](/api-reference/websdk4/changelog)',
  ],
  moduleGroupLabel: 'Modules',
  repository: 'https://www.npmjs.com/package/voximplant-websdk',
  revision: '4.15.0-3039',
  publicTag: '4.15.0-3039',
  version: '4.15.0-3039',
  sourcePath: 'https://voximplant.com/api/v2/getDoc?fqdn=references.websdk',
  snapshot: 'scripts/sdk-reference/platforms/web4/input.json',
  sha256: PUBLISHED_SHA256,
  report: 'voxdoc/reports/web4.json',
  sourceAliases: 'scripts/sdk-reference/platforms/web4/source-aliases.json',
  placement: { beforeSlug: 'androidsdk', replaceSlugs: ['websdk4'] },
  extraKinds: ['events'],
  parameterKinds: ['prop'],
  symbolIcons: { events: 'fa-duotone fa-bolt' },
  eventMemberHeading: 'Events',
  releaseAnchors: true,
  childPageAnchors: true,
  samePageFragments: true,
  externalReferences: {
    '/docs/references/websdk/push-notifications': {
      url: 'https://voximplant.com/docs/references/websdk/push-notifications',
      reason: 'The published 4.15.0-3039 API tree has no push-notifications symbol. Messenger.manageNotification links to that legacy tutorial, not to an API member.',
    },
  },
  prepareTree,
  redirects,
});
