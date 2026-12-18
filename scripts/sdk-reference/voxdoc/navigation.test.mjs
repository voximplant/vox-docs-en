import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { buildModel, generateVoxdoc, PLATFORMS, webFolderIcon } from './generate.mjs';
import { SYMBOL_ICONS } from './icons.mjs';
import { androidModuleLabel, collectNavigationRoutes, refineVoxdocNavigation } from './navigation.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const readTree = platform => JSON.parse(fs.readFileSync(path.join(HERE, 'input', `${platform}.json`), 'utf8').replace(/^\uFEFF/, ''));
const generated = {
  android: generateVoxdoc({ platform: 'android' }),
  web: generateVoxdoc({ platform: 'web' }),
};
const models = {
  android: buildModel(readTree('android'), PLATFORMS.android),
  web: buildModel(readTree('web'), PLATFORMS.web),
};
const refined = {
  android: refineVoxdocNavigation(generated.android.navigation, models.android),
  web: refineVoxdocNavigation(generated.web.navigation, models.web),
};

const PAGE_KEYS = new Set(['page', 'path', 'slug', 'icon', 'hidden', 'noindex', 'availability', 'profile', 'viewers', 'orphaned', 'feature-flag']);
const SECTION_KEYS = new Set(['section', 'path', 'contents', 'slug', 'icon', 'hidden', 'collapsed', 'collapsible', 'collapsed-by-default', 'skip-slug', 'availability', 'profile', 'viewers', 'orphaned', 'feature-flag']);
const KIND_LABEL = /\((class|interface|enum|error class|typedef|object|function)\)$/;

function walk(nodes, visit) {
  for (const node of nodes || []) {
    visit(node);
    if (node.contents) walk(node.contents, visit);
  }
}

function findAll(root, predicate) {
  const found = [];
  const nodes = Array.isArray(root) ? root : root.contents;
  walk(nodes, node => { if (predicate(node)) found.push(node); });
  return found;
}

function findOne(root, predicate) {
  const found = findAll(root, predicate);
  assert.equal(found.length, 1);
  return found[0];
}

function assertFernShape(node) {
  const keys = Object.keys(node);
  if (node.page) {
    assert.equal(node.section, undefined);
    assert.equal(node.contents, undefined);
    for (const key of keys) assert.ok(PAGE_KEYS.has(key), key);
    assert.equal(KIND_LABEL.test(node.page), false, node.page);
  } else if (node.section) {
    assert.equal(node.page, undefined);
    assert.ok(Array.isArray(node.contents) && node.contents.length > 0);
    for (const key of keys) assert.ok(SECTION_KEYS.has(key), key);
    assert.equal(KIND_LABEL.test(node.section), false, node.section);
    for (const child of node.contents) assertFernShape(child);
  } else {
    assert.fail(`Unexpected navigation node ${keys.join(', ')}`);
  }
}

function routeEntries(navigation) {
  return [...collectNavigationRoutes([navigation], ['api-reference']).entries()].sort((left, right) => left[0].localeCompare(right[0]));
}

test('Android root modules use readable labels without changing package routes or icons', () => {
  assert.deepEqual(
    refined.android.contents.filter(node => node.section).map(node => [node.slug, node.section, node.icon]),
    [
      ['android/sdk/calls', 'Calls', 'fa-duotone fa-phone'],
      ['android/sdk/core', 'Core', 'fa-duotone fa-cube'],
      ['android/sdk/logging', 'Logging', 'fa-duotone fa-file-lines'],
      ['android/sdk/renderer/compose', 'Renderer Compose', 'fa-duotone fa-display'],
      ['android/sdk/video/effects', 'Video Effects', 'fa-duotone fa-wand-magic-sparkles'],
      ['android/sdk/video/processor', 'Video Processor', 'fa-duotone fa-video'],
    ],
  );
  assert.equal(refined.android.contents[0].page, 'Overview');
  assert.equal(refined.android.contents[0].icon, 'fa-duotone fa-list-check');
  const logging = findOne(refined.android, node => node.slug === 'android/sdk/logging' && node.section === 'Logging');
  assert.equal(logging.contents[0].slug, 'overview');
  assert.equal(logging.contents.some(node => node.section), false);
  assert.deepEqual(routeEntries(refined.android), routeEntries(generated.android.navigation));
});

test('VideoSource.Error is a collapsed section with its parent page and owned classes', () => {
  const videoSource = findOne(refined.android, node => node.path === 'docs/pages/api-reference/androidsdk3/android/sdk/calls/video/videosource.mdx');
  const error = findOne(videoSource.contents, node => node.path?.endsWith('/videosource/error.mdx'));
  assert.equal(videoSource.section, 'VideoSource');
  assert.equal(videoSource.collapsed, true);
  assert.deepEqual(videoSource.contents.map(node => node.section || node.page), ['StopReason', 'EventsListener', 'Error']);
  assert.equal(error.section, 'Error');
  assert.equal(error.page, undefined);
  assert.equal(error.collapsed, true);
  assert.equal(error['skip-slug'], undefined);
  assert.equal(error.slug, 'error');
  assert.deepEqual(error.contents.map(node => node.page), [
    'NotInitialized', 'CameraError', 'CameraNotFound', 'CameraPermissionRequired', 'Interrupted',
  ]);
  assert.deepEqual(error.contents.map(node => node.slug), [
    'notinitialized', 'cameraerror', 'cameranotfound', 'camerapermissionrequired', 'interrupted',
  ]);
  assert.equal(error.contents.every(node => node.section == null && node.collapsed == null), true);

  const routes = collectNavigationRoutes([refined.android], ['api-reference']);
  assert.equal(
    routes.get('/api-reference/androidsdk3/android/sdk/calls/video/videosource/error'),
    'docs/pages/api-reference/androidsdk3/android/sdk/calls/video/videosource/error.mdx',
  );
  assert.equal(
    routes.get('/api-reference/androidsdk3/android/sdk/calls/video/videosource/error/notinitialized'),
    'docs/pages/api-reference/androidsdk3/android/sdk/calls/video/videosource/error/notinitialized.mdx',
  );
  assert.equal(routes.has('/api-reference/androidsdk3/android/sdk/calls/video/videosource/error/overview'), false);
  for (const symbol of generated.android.symbols) assert.equal(routes.has(symbol.url.split('#')[0]), true, symbol.id);
});

test('ordinary pages and non-owned nested types keep their pages and canonical routes', () => {
  const video = findOne(refined.android, node => node.section === 'video' && node.slug === 'video');
  const camera = findOne(video.contents, node => node.path?.endsWith('/cameradevice.mdx'));
  const cameraSource = findOne(video.contents, node => node.path?.endsWith('/cameravideosource.mdx'));
  assert.equal(camera.page, 'CameraDevice');
  assert.equal(camera.slug, 'cameradevice');
  assert.equal(camera.section, undefined);
  assert.equal(cameraSource.page, 'CameraVideoSource');
  assert.equal(video.contents.some(node => node.page === 'StopReason' || node.page === 'NotInitialized'), false);

  const stream = findOne(refined.android, node => node.path?.endsWith('/videostream.mdx'));
  assert.equal(stream.section, 'VideoStream');
  assert.equal(stream.collapsed, true);
  assert.deepEqual(stream.contents.map(node => [node.page, node.slug]), [
    ['Error', 'error'],
    ['RendererCallback', 'renderercallback'],
    ['OnSizeChangedCallback', 'onsizechangedcallback'],
  ]);
  const decision = findOne(refined.android, node => node.path?.endsWith('/callupgradedecision.mdx'));
  assert.equal(decision.section, 'CallUpgradeDecision');
  assert.deepEqual(decision.contents.map(node => node.page), ['Callback', 'Error']);
  const background = findOne(refined.android, node => node.path?.endsWith('/video/effects/background.mdx'));
  assert.equal(background.section, 'Background');
  assert.deepEqual(background.contents.map(node => node.page), ['Blur', 'Replacement']);
  const source = findOne(refined.android, node => node.path?.endsWith('/backgroundsource.mdx'));
  assert.equal(source.section, 'BackgroundSource');
  assert.deepEqual(source.contents.map(node => node.page), ['Image']);

  const ownedSections = findAll(refined.android, node => node.section && node.path && node.collapsed === true);
  assert.deepEqual(ownedSections.map(node => node.path).sort(), [
    'docs/pages/api-reference/androidsdk3/android/sdk/calls/callupgradedecision.mdx',
    'docs/pages/api-reference/androidsdk3/android/sdk/calls/video/videosource.mdx',
    'docs/pages/api-reference/androidsdk3/android/sdk/calls/video/videosource/error.mdx',
    'docs/pages/api-reference/androidsdk3/android/sdk/calls/videostream.mdx',
    'docs/pages/api-reference/androidsdk3/android/sdk/video/effects/background.mdx',
    'docs/pages/api-reference/androidsdk3/android/sdk/video/effects/backgroundsource.mdx',
  ]);
  walk(refined.android.contents, assertFernShape);
  assert.deepEqual(refineVoxdocNavigation(refined.android, models.android), refined.android);
});

test('Web navigation stays flat where the source has no owned nested pages', () => {
  assert.deepEqual(refined.web, generated.web.navigation);
  const callEvents = findOne(refined.web, node => node.section === 'CallEvents' && node.slug === 'callevents');
  const pages = callEvents.contents.filter(node => node.page).map(node => node.page);
  assert.ok(pages.includes('CallEvent'));
  assert.ok(pages.includes('CallConnectedPayload'));
  assert.equal(callEvents.contents.some(node => node.section === 'CallConnected' || node.section === 'CallEvent'), false);
  assert.equal(findAll(refined.web, node => node.section && node.path).length, 0);
  const routes = collectNavigationRoutes([refined.web], ['api-reference']);
  for (const symbol of generated.web.symbols) assert.equal(routes.has(symbol.url.split('#')[0]), true, symbol.id);
});

test('a dotted type name is not split unless the source owns the child', () => {
  const dotted = { raw: { title: 'VideoSource.Error', kind: 'class' }, relative: 'dotted', file: 'dotted.mdx', isPage: true, children: [] };
  const realChild = { raw: { title: 'RealChild', kind: 'class' }, relative: 'pkg/owner/realchild', file: 'pkg/owner/realchild.mdx', isPage: true, children: [] };
  const owner = { raw: { title: 'Owner', kind: 'class' }, relative: 'pkg/owner', file: 'pkg/owner.mdx', isPage: true, children: [realChild] };
  const calls = {
    raw: { title: 'com.voximplant.android.sdk.calls', kind: 'ref_folder' },
    relative: 'pkg',
    file: 'pkg/overview.mdx',
    isPage: true,
    children: [owner],
  };
  const navigation = {
    section: 'Android SDK v3',
    slug: 'androidsdk3',
    contents: [
      { page: 'VideoSource.Error', path: 'docs/pages/api-reference/androidsdk3/dotted.mdx', slug: 'dotted' },
      {
        section: 'com.voximplant.android.sdk.calls',
        slug: 'pkg',
        icon: 'fa-duotone fa-phone',
        contents: [
          { page: 'Overview', path: 'docs/pages/api-reference/androidsdk3/pkg/overview.mdx', slug: 'overview' },
          { page: 'Owner', path: 'docs/pages/api-reference/androidsdk3/pkg/owner.mdx', slug: 'owner' },
          { page: 'RealChild', path: 'docs/pages/api-reference/androidsdk3/pkg/owner/realchild.mdx', slug: 'owner/realchild' },
        ],
      },
    ],
  };
  const model = { config: { route: 'androidsdk3' }, roots: [dotted, calls] };
  const result = refineVoxdocNavigation(navigation, model);
  assert.equal(result.contents[0].page, 'VideoSource.Error');
  assert.equal(result.contents[0].slug, 'dotted');
  assert.equal(result.contents[1].section, 'Calls');
  assert.equal(result.contents[1].slug, 'pkg');
  assert.equal(result.contents[1].icon, 'fa-duotone fa-phone');
  const folded = result.contents[1].contents[1];
  assert.equal(folded.section, 'Owner');
  assert.equal(folded.path, 'docs/pages/api-reference/androidsdk3/pkg/owner.mdx');
  assert.equal(folded.collapsed, true);
  assert.deepEqual(folded.contents, [
    { page: 'RealChild', path: 'docs/pages/api-reference/androidsdk3/pkg/owner/realchild.mdx', slug: 'realchild' },
  ]);
  assert.deepEqual(routeEntries(result), routeEntries(navigation));

  const webSibling = {
    section: 'Web SDK v5',
    slug: 'websdk5',
    contents: [{
      section: 'Call',
      slug: 'call',
      contents: [
        { page: 'Overview', path: 'docs/pages/api-reference/websdk5/call/overview.mdx', slug: 'overview' },
        { page: 'Foo', path: 'docs/pages/api-reference/websdk5/call/foo.mdx', slug: 'foo' },
        { page: 'FooPayload', path: 'docs/pages/api-reference/websdk5/call/foopayload.mdx', slug: 'foopayload' },
      ],
    }],
  };
  const foo = { raw: { title: 'Foo', kind: 'class' }, relative: 'call/foo', file: 'call/foo.mdx', isPage: true, children: [] };
  const payload = { raw: { title: 'FooPayload', kind: 'typedef' }, relative: 'call/foopayload', file: 'call/foopayload.mdx', isPage: true, children: [] };
  const call = { raw: { title: 'Call', kind: 'module' }, relative: 'call', file: 'call/overview.mdx', isPage: true, children: [foo, payload] };
  assert.deepEqual(
    refineVoxdocNavigation(webSibling, { config: { route: 'websdk5' }, roots: [call] }),
    webSibling,
  );
});

test('Android v3 symbol pages use the shared kind icons', () => {
  assert.equal(refined.android.icon, undefined);
  const repo = path.resolve(HERE, '../../..');
  const kindByPath = new Map();
  for (const record of models.android.records) {
    if (!record.isPage) continue;
    kindByPath.set(`docs/pages/api-reference/androidsdk3/${record.file}`, record.raw.kind);
  }
  function assertSymbolIcon(node) {
    const kind = kindByPath.get(node.path);
    assert.ok(SYMBOL_ICONS[kind], `${node.page || node.section} kind ${kind || 'unknown'}`);
    assert.equal(node.icon, SYMBOL_ICONS[kind], `${node.page || node.section} ${kind}`);
    assert.equal(fs.existsSync(path.join(repo, 'fern', node.icon.slice(2))), true, node.icon);
  }
  walk(refined.android.contents, node => {
    assert.ok(node.icon, node.page || node.section);
    if (node.page === 'Overview' && node.slug === 'overview' && node.path !== refined.android.contents[0].path) {
      assert.equal(node.icon, 'fa-duotone fa-book-open', node.path);
    }
    if (node.page && node.page !== 'Overview') assertSymbolIcon(node);
    if (node.section && node.path) assertSymbolIcon(node);
  });
  const video = findOne(refined.android, node => node.section === 'video' && node.slug === 'video');
  assert.equal(video.icon, 'fa-duotone fa-folder');
  const error = findOne(refined.android, node => node.path?.endsWith('/videosource/error.mdx'));
  assert.equal(kindByPath.get(error.path), 'class');
  assert.equal(error.icon, './docs/assets/sdk-icons/class.svg');
  const cameraSource = findOne(refined.android, node => node.path?.endsWith('/cameravideosource.mdx'));
  assert.equal(kindByPath.get(cameraSource.path), 'object');
  assert.equal(cameraSource.icon, './docs/assets/sdk-icons/class.svg');
  const renderer = findOne(refined.android, node => node.path?.endsWith('/videorenderer.mdx'));
  assert.equal(kindByPath.get(renderer.path), 'method');
  assert.equal(renderer.icon, './docs/assets/sdk-icons/function.svg');
});

test('Web SDK navigation gives every entry an icon', () => {
  assert.equal(webFolderIcon('Errors'), 'fa-duotone fa-circle-exclamation');
  assert.equal(webFolderIcon('ConnectionErrors'), 'fa-duotone fa-circle-exclamation');
  assert.equal(webFolderIcon('Events'), 'fa-duotone fa-bolt');
  assert.equal(webFolderIcon('CallManagerEvents'), 'fa-duotone fa-bolt');
  assert.equal(webFolderIcon('Logger'), 'fa-duotone fa-file-lines');
  assert.equal(webFolderIcon('Watchable'), 'fa-duotone fa-eye');
  assert.equal(webFolderIcon('AnythingElse'), 'fa-duotone fa-folder');
  assert.equal(refined.android.contents[0].icon, 'fa-duotone fa-list-check');

  const repo = path.resolve(HERE, '../../..');
  const folderIcons = new Set([
    'fa-duotone fa-circle-exclamation',
    'fa-duotone fa-bolt',
    'fa-duotone fa-file-lines',
    'fa-duotone fa-eye',
    'fa-duotone fa-folder',
  ]);
  let folders = 0;
  let nestedOverviews = 0;
  walk(refined.web.contents, node => {
    assert.ok(node.icon, node.page || node.section);
    if (node.section && folderIcons.has(node.icon)) folders++;
    if (node.page === 'Overview' && node.icon === 'fa-duotone fa-book-open') nestedOverviews++;
    if (node.page && node.page !== 'Overview' && node.page !== 'Changelog') {
      assert.match(node.icon, /^\.\/docs\/assets\/sdk-icons\/(?:class|interface|enum|typedef|function|error|const)\.svg$/, node.page);
      assert.equal(fs.existsSync(path.join(repo, 'fern', node.icon.slice(2))), true, node.icon);
    }
  });
  assert.equal(folders, 18);
  assert.equal(nestedOverviews, 29);
  assert.equal(refined.web.contents[0].icon, 'fa-duotone fa-list-check');
  assert.equal(refined.web.contents.at(-1).icon, 'fa-duotone fa-list-timeline');
  const callEvents = findOne(refined.web, node => node.section === 'CallEvents');
  assert.equal(callEvents.icon, 'fa-duotone fa-bolt');
  const logger = findOne(refined.web, node => node.section === 'Logger');
  assert.equal(logger.icon, 'fa-duotone fa-file-lines');
  const callPage = findOne(refined.web, node => node.page === 'Call' && node.path?.endsWith('/call/call.mdx'));
  assert.equal(callPage.icon, './docs/assets/sdk-icons/interface.svg');
  const roundTrip = YAML.parse(YAML.stringify(refined.web));
  assert.equal(callPage.icon, findOne(roundTrip, node => node.page === 'Call' && node.path?.endsWith('/call/call.mdx')).icon);
  assert.equal(callEvents.icon, findOne(roundTrip, node => node.section === 'CallEvents').icon);
});

test('folded Web pages keep the icon navigation already stored on the page', () => {
  const child = { raw: { title: 'Child', kind: 'error_class' }, relative: 'call/foo/child', file: 'call/foo/child.mdx', isPage: true, children: [] };
  const foo = { raw: { title: 'Foo', kind: 'class' }, relative: 'call/foo', file: 'call/foo.mdx', isPage: true, children: [child] };
  const call = { raw: { title: 'Call', kind: 'module' }, relative: 'call', file: 'call/overview.mdx', isPage: true, children: [foo] };
  const navigation = {
    section: 'Web SDK v5',
    slug: 'websdk5',
    icon: 'fa-duotone fa-code',
    contents: [{
      section: 'Call',
      slug: 'call',
      icon: 'fa-duotone fa-phone',
      contents: [
        { page: 'Overview', path: 'docs/pages/api-reference/websdk5/call/overview.mdx', slug: 'overview', icon: 'fa-duotone fa-book-open' },
        { page: 'Foo', path: 'docs/pages/api-reference/websdk5/call/foo.mdx', slug: 'foo', icon: './docs/assets/sdk-icons/class.svg' },
        { page: 'Child', path: 'docs/pages/api-reference/websdk5/call/foo/child.mdx', slug: 'foo/child', icon: './docs/assets/sdk-icons/error.svg' },
      ],
    }],
  };
  const result = refineVoxdocNavigation(navigation, { config: { route: 'websdk5' }, roots: [call] });
  const folded = result.contents[0].contents[1];
  assert.equal(folded.section, 'Foo');
  assert.equal(folded.icon, './docs/assets/sdk-icons/class.svg');
  assert.equal(folded.contents[0].icon, './docs/assets/sdk-icons/error.svg');
  assert.equal(result.contents[0].icon, 'fa-duotone fa-phone');
  assert.deepEqual(routeEntries(result), routeEntries(navigation));
});

test('readable Android module labels only shorten real package titles', () => {
  assert.equal(androidModuleLabel('com.voximplant.android.sdk.calls'), 'Calls');
  assert.equal(androidModuleLabel('com.voximplant.android.sdk.video.effects'), 'Video Effects');
  assert.equal(androidModuleLabel('com.voximplant.android.sdk.video.processor'), 'Video Processor');
  assert.equal(androidModuleLabel('com.voximplant.android.sdk.renderer.compose'), 'Renderer Compose');
  assert.equal(androidModuleLabel('video'), 'video');
  assert.equal(androidModuleLabel('VideoSource.Error'), 'VideoSource.Error');
  assert.equal(androidModuleLabel('Calls'), 'Calls');
});
