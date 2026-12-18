#!/usr/bin/env node
/**
 * Guardrails for generated VoxEngine API Reference output.
 *
 * These checks catch regressions that Fern preview surfaces late: missing
 * consolidated pages in navigation, generated public redirects, visible
 * TODO stubs, and JSX-inline code that can confuse MDX/acorn parsing.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '@mdx-js/mdx';
import YAML from 'yaml';

import { parseVoxEngineTypings } from './lib/voxengine-ast.mjs';
import { renderVoxEngineMdx } from './lib/mdx-renderer.mjs';
import { buildReferenceModel, isDeniedReferenceSymbol } from './lib/reference-model.mjs';
import { loadReferenceConfig } from './lib/reference-config.mjs';
import { toKebab, toMemberAnchor, SCENARIO_GLOBALS_SLUG } from './lib/slug-utils.mjs';
import {
  collectUnreviewedVendorHitsFromIr,
  documentMentionsVendor,
  formatUnreviewedVendorError,
  matchesVendorPattern,
  shouldHideVendorMember,
} from '../../shared/int-vendor-filter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const DTS_PATH = path.join(REPO_ROOT, 'typings/voxengine.d.ts');
const DOCS_YML = path.join(REPO_ROOT, 'fern/docs.yml');
const CONFIG_PATH = path.join(__dirname, 'voxengine-reference.config.yml');

const errors = [];

function fail(message) {
  errors.push(message);
}

function loadYaml(filePath) {
  return YAML.parse(fs.readFileSync(filePath, 'utf-8')) || {};
}

function collectNavPaths(node, out = new Set()) {
  if (!node || typeof node !== 'object') return out;
  if (node.path) out.add(node.path);
  for (const child of node.contents || []) collectNavPaths(child, out);
  return out;
}

function navPathToPublicRoute(navPath, slug) {
  const prefix = 'docs/pages/api-reference/voxengine/';
  if (!String(navPath || '').startsWith(prefix)) return null;

  let relative = navPath.slice(prefix.length).replace(/\.mdx$/, '');
  if (relative.endsWith('/index')) relative = relative.slice(0, -'/index'.length);
  if (slug) {
    const segments = relative.split('/');
    segments[segments.length - 1] = slug;
    relative = segments.join('/');
  }

  return `/api-reference/voxengine${relative ? `/${relative}` : ''}`;
}

function collectNavRoutes(node, out = new Set()) {
  if (!node || typeof node !== 'object') return out;
  if (node.path) {
    const route = navPathToPublicRoute(node.path, node.slug);
    if (route) {
      out.add(route);
      if (node.path.endsWith('/index.mdx')) {
        out.add(`${route}/overview`);
      }
    }
  }
  if (typeof node.href === 'string' && node.href.startsWith('/api-reference/voxengine')) {
    out.add(node.href.replace(/\/$/, ''));
  }
  for (const child of node.contents || []) collectNavRoutes(child, out);
  return out;
}

function assertNavigationPathsExist(referenceModel) {
  for (const navPath of collectNavPaths(referenceModel.navigation)) {
    if (!fs.existsSync(path.join(REPO_ROOT, 'fern', navPath))) {
      fail(`Generated navigation points to a missing page (${navPath})`);
    }
  }
}

function assertGeneratedApiLinksInNav(pages, referenceModel) {
  const navPaths = collectNavPaths(referenceModel.navigation);
  const navRoutes = collectNavRoutes(referenceModel.navigation);
  for (const [source] of referenceModel.publicUrlRedirects || []) {
    navRoutes.add(source);
  }
  const routePattern = /\/api-reference\/voxengine(?:\/[A-Za-z0-9_~!$&'=+@%/-]+)?/g;

  for (const page of pages) {
    const pageNavPath = `docs/pages/api-reference/${page.relativePath}`;
    if (!navPaths.has(pageNavPath)) continue;

    for (const match of page.contents.matchAll(routePattern)) {
      const route = match[0];
      if (!navRoutes.has(route)) {
        fail(
          `${page.relativePath}:${lineNumberAt(page.contents, match.index)}: generated API link has no navigation route (${route})`,
        );
      }
    }
  }
}

function assertNoExternalVoximplantDocLinks(pages) {
  const externalDocsPattern =
    /https?:\/\/(?:docs\.voximplant\.ai|(?:www\.)?voximplant\.com\/(?:docs|guides|references))(?=\/|[\s)"'<\]}]|$)/gi;

  for (const page of pages) {
    for (const match of page.contents.matchAll(externalDocsPattern)) {
      fail(
        `${page.relativePath}:${lineNumberAt(page.contents, match.index)}: Voximplant documentation link must use a local route (${match[0]})`,
      );
    }
  }
}

function assertConsolidatedPagesInNav(config, referenceModel) {
  const navPaths = collectNavPaths(referenceModel.navigation);
  for (const page of config.pages || []) {
    const symbol = referenceModel.symbols.get(page.symbol);
    if (!symbol?.pagePath) continue;
    if (isDeniedReferenceSymbol(symbol)) continue;
    const expected = `docs/pages/api-reference/${symbol.pagePath}`;
    if (!navPaths.has(expected)) {
      fail(`${page.symbol}: consolidated host page is missing from generated navigation (${expected})`);
    }
  }
}

function assertPublicRedirects(referenceModel, docsYml) {
  const redirects = docsYml.redirects || [];
  for (const [source, destination] of referenceModel.publicUrlRedirects || []) {
    const hit = redirects.find((redirect) => redirect.source === source && redirect.destination === destination);
    if (!hit) {
      fail(`${source}: generated public redirect is missing docs.yml entry to ${destination}`);
    }
  }
}

function assertEmptyTypePages(config, pages, referenceModel) {
  const relativePaths = new Set(pages.map((page) => page.relativePath));
  for (const [name, spec] of Object.entries(config.emptyTypePages || {})) {
    const relativePath = `voxengine/${toKebab(name)}.mdx`;
    if (spec.mode === 'see-also') {
      const page = pages.find((entry) => entry.relativePath === relativePath);
      if (!page) {
        fail(`${name}: see-also mode did not emit ${relativePath}`);
        continue;
      }
      if (!page.contents.includes('<Card')) {
        fail(`${name}: see-also page is missing a Card to ${spec.target}`);
      }
      if (!page.contents.includes(spec.target)) {
        fail(`${name}: see-also page does not mention ${spec.target}`);
      }
    }
    if (spec.mode === 'redirect') {
      if (relativePaths.has(relativePath)) {
        fail(`${name}: redirect mode still emits ${relativePath}`);
      }
      const sourceUrl = `/api-reference/voxengine/${toKebab(name)}`;
      const destination = referenceModel.publicUrlRedirects?.get(sourceUrl);
      if (!destination) {
        fail(`${name}: redirect mode missing publicUrlRedirects entry for ${sourceUrl}`);
      }
    }
  }
}

function assertNoVisibleProviderTodos(pages) {
  for (const page of pages) {
    const providerTodo = /TODO — manual review needed|^\|[^|\n]*`data(?:\.[^`]*)?`[^|\n]*\|[^|\n]*\|[^|\n]*\|[^|\n]*\bTODO\b[^|\n]*\|/im;
    if (providerTodo.test(page.contents)) {
      fail(`${page.relativePath}: generated MDX contains visible provider TODO payload text`);
    }
  }
}

function assertMdxInlineCodeIsJsxSafe(pages) {
  for (const page of pages) {
    const codeTags = page.contents.matchAll(/<code>([\s\S]*?)<\/code>/g);
    for (const match of codeTags) {
      const inner = match[1];
      if (/[{}]/.test(inner)) {
        fail(`${page.relativePath}: <code> contains raw curly braces; escape as &#123; and &#125;`);
      }
    }
  }
}

function assertRawEventLiteralsHidden(pages) {
  for (const page of pages) {
    const rawEventLiteral = /^`[A-Z][A-Za-z0-9]*(?:\.[A-Za-z0-9_]+)+`\s*\n\s*Event constant:/gm;
    if (rawEventLiteral.test(page.contents)) {
      fail(`${page.relativePath}: generated MDX exposes raw event string literals as standalone lines`);
    }
  }
}

function stripFencedCodeBlocks(contents) {
  return String(contents || '').replace(/(^|\n)([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\2\3[ \t]*(?=\n|$)/g, (match) =>
    match.replace(/[^\n]/g, ' '),
  );
}

function lineNumberAt(contents, index) {
  return String(contents || '').slice(0, index).split(/\r?\n/).length;
}

function assertNoInlineCodeLinks(pages) {
  for (const page of pages) {
    const scan = stripFencedCodeBlocks(page.contents);
    const malformed = scan.matchAll(/`[^`\n]+`\([^)\n]+\)/g);
    for (const match of malformed) {
      const excerpt = match[0].replace(/\s+/g, ' ');
      fail(`${page.relativePath}:${lineNumberAt(scan, match.index)}: inline-code label looks like a malformed link: ${excerpt}`);
    }
  }
}

function stripFrontmatter(contents) {
  return String(contents || '').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
}

function generatedPageRoute(page) {
  let relative = String(page.relativePath || '').replace(/^voxengine\//, '').replace(/\.mdx$/, '');
  if (relative.endsWith('/index')) relative = relative.slice(0, -'/index'.length);
  return `${VOXENGINE_BASE}${relative ? `/${relative}` : ''}`;
}

const VOXENGINE_BASE = '/api-reference/voxengine';

function headingAnchorBase(markdownHeading) {
  const raw = String(markdownHeading || '').replace(/^#{1,6}\s+/, '');
  const startsWithIcon = /^<Icon\b/.test(raw);
  const title = raw.replace(/<[^>]+>/g, '').trim().toLowerCase();
  if (startsWithIcon) return `-${title.replace(/[^a-z0-9]/g, '')}`;
  return title.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

let componentHeadingPages = new Set();

function collectPageAnchors(page) {
  const currentHeadingIds = componentHeadingPages.has(page.relativePath);
  const explicit = [...page.contents.matchAll(/<a\s+id="([^"]+)"/g)].map((match) => match[1]);
  const explicitCounts = new Map();
  for (const id of explicit) explicitCounts.set(id, (explicitCounts.get(id) || 0) + 1);
  for (const [id, count] of explicitCounts) {
    if (count > 1) fail(`${page.relativePath}: generated MDX emits duplicate explicit anchor ${id} (${count} copies)`);
  }

  const headingCounts = new Map();
  const headings = [];
  for (const match of page.contents.matchAll(/^#{1,6}\s+.+$/gm)) {
    const base = currentHeadingIds ? headingAnchorBase(match[0]).replace(/^-/, '') : headingAnchorBase(match[0]);
    if (!base) continue;
    const count = headingCounts.get(base) || 0;
    headingCounts.set(base, count + 1);
    headings.push(count === 0 ? base : `${base}-${count}`);
  }

  if (currentHeadingIds) {
    for (const match of page.contents.matchAll(/<Accordion\b[^>]*\btitle="([^"]+)"/g)) {
      headings.push(match[1].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''));
    }
  }
  const headingSet = new Set(headings);
  for (const id of explicitCounts.keys()) {
    if (headingSet.has(id)) {
      fail(`${page.relativePath}: explicit anchor duplicates a generated heading id (${id})`);
    }
  }
  return new Set([...explicitCounts.keys(), ...headings]);
}

function assertGeneratedFragmentsResolve(pages) {
  const routeToPage = new Map(pages.map((page) => [generatedPageRoute(page), page]));
  const anchorsByPage = new Map(pages.map((page) => [page, collectPageAnchors(page)]));

  for (const page of pages) {
    const links = page.contents.matchAll(/\]\(([^)\s]*?)#([^)\s]+)\)/g);
    for (const match of links) {
      const route = match[1] || generatedPageRoute(page);
      if (route && !route.startsWith(VOXENGINE_BASE)) continue;
      const targetPage = routeToPage.get(route);
      if (!targetPage) continue;
      const fragment = decodeURIComponent(match[2]);
      if (!anchorsByPage.get(targetPage).has(fragment)) {
        fail(
          `${page.relativePath}:${lineNumberAt(page.contents, match.index)}: generated fragment has no target (${route}#${fragment})`,
        );
      }
    }
  }
}

function assertTabAnchorMapsAreConsistent(pages) {
  for (const page of pages) {
    const pageAnchors = collectPageAnchors(page);
    const tabIds = new Set([...page.contents.matchAll(/<Tab\b[^>]*\bid="([^"]+)"/g)].map((match) => match[1]));
    for (const match of page.contents.matchAll(
      /data-voxengine-tab-anchor="([^"]+)"\s+data-voxengine-tab="([^"]+)"/g,
    )) {
      const [, anchor, tabId] = match;
      if (!pageAnchors.has(anchor)) {
        fail(`${page.relativePath}:${lineNumberAt(page.contents, match.index)}: tab map points to missing anchor (${anchor})`);
      }
      if (!tabIds.has(tabId)) {
        fail(`${page.relativePath}:${lineNumberAt(page.contents, match.index)}: tab map points to missing tab (${tabId})`);
      }
    }
  }
}

async function assertMdxCompiles(pages) {
  for (const page of pages) {
    try {
      await compile(stripFrontmatter(page.contents), {
        jsx: true,
        development: false,
        remarkPlugins: [
          () => (tree) => {
            function textContent(node) {
              if (typeof node?.value === 'string') return node.value;
              return (node?.children || []).map(textContent).join('');
            }

            function visit(node) {
              if (node?.type === 'link') {
                const label = textContent(node);
                if (/^https?:\/\//i.test(label) && label !== node.url) {
                  fail(
                    `${page.relativePath}:${node.position?.start?.line || 1}: URL-like link label does not match its target (${label} -> ${node.url})`,
                  );
                }
              }
              for (const child of node?.children || []) visit(child);
            }

            visit(tree);
          },
        ],
      });
    } catch (error) {
      fail(`${page.relativePath}: MDX parser failed: ${error.message}`);
    }
  }
}

function assertNoDeniedVoxEnginePathsOnDisk() {
  const root = path.join(REPO_ROOT, 'fern/docs/pages/api-reference/voxengine');
  if (!fs.existsSync(root)) return;
  const forbidden = [
    /[/\\]voximplant-avatar[/\\]/i,
    /[/\\]ivr[/\\]/i,
    /[/\\]ivr-state\.mdx$/i,
    /[/\\]voice-avatar\.mdx$/i,
    /[/\\]yandex(?:-v3)?[/\\]/i,
    /[/\\]t-bank[/\\]/i,
    /[/\\]tinkoff[/\\]/i,
    /[/\\]salute-speech[/\\]/i,
    /[/\\]smart-speech[/\\]/i,
    /[/\\]sber[/\\]/i,
    /[/\\]gigachat[/\\]/i,
  ];

  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full);
        continue;
      }
      if (!ent.isFile() || !ent.name.endsWith('.mdx')) continue;
      const posix = full.split(path.sep).join('/');
      if (forbidden.some((re) => re.test(posix))) {
        fail(`Denied VoxEngine path must be absent: ${path.relative(REPO_ROOT, full)}`);
      }
    }
  }

  walk(root);
}

function navLabel(node) {
  return node?.page || node?.section || node?.path || 'unknown';
}

function assertNoUnreviewedVendorHits(ir) {
  const hits = collectUnreviewedVendorHitsFromIr(ir);
  if (hits.length) fail(formatUnreviewedVendorError(hits, 'voxengine.d.ts'));
}

function assertGeneratedPagesHideVendors(pages) {
  for (const page of pages) {
    if (documentMentionsVendor(page.contents) || matchesVendorPattern(page.relativePath)) {
      fail(`${page.relativePath}: generated VoxEngine MDX still mentions a filtered INT vendor`);
    }
  }
}
function assertNoUncategorizedVoxEngineSymbols(referenceConfig, referenceModel) {
  if (referenceConfig.navigation?.allowOther === true) return;

  const uncategorized = referenceModel.uncategorized || [];
  if (uncategorized.length > 0) {
    fail(
      `Uncategorized VoxEngine symbols must be added to scripts/voxengine/api-reference/voxengine-reference.config.yml: ${
        uncategorized.map(navLabel).join(', ')
      }`,
    );
  }

  const otherSection = (referenceModel.navigation?.contents || []).find((node) => node.section === 'Other');
  if (otherSection) {
    fail('Generated VoxEngine navigation must not contain an Other section unless navigation.allowOther is true.');
  }
}

function assertNamespaceConstantsRendered(ir, pages) {
  const byPath = new Map(pages.map((page) => [page.relativePath, page]));

  function walk(ns) {
    if (isDeniedReferenceSymbol(ns)) return;
    const constants = (ns.constants || []).filter((item) => !shouldHideVendorMember(item));
    if (constants.length > 0) {
      const relativePath = `voxengine/${ns.slug}/index.mdx`;
      const page = byPath.get(relativePath);
      if (!page) {
        fail(`${ns.qualifiedName}: namespace constants have no generated page (${relativePath})`);
      } else {
        const samples = [
          constants[0],
          constants[Math.floor((constants.length - 1) / 2)],
          constants[constants.length - 1],
        ];
        for (const constant of samples) {
          const anchor = toMemberAnchor(constant.name);
          if (!anchor || !page.contents.includes(`id="${anchor}"`)) {
            fail(`${ns.qualifiedName}: constant ${constant.name} is missing from ${relativePath}`);
          }
        }
        if (!page.contents.includes('## Constants')) {
          fail(`${ns.qualifiedName}: ${relativePath} is missing a Constants section`);
        }
      }
    }
    for (const sub of ns.subNamespaces || []) walk(sub);
  }

  for (const ns of ir.namespaces || []) walk(ns);
}

function assertNoOverviewOnlySections(node, trail = []) {
  if (!node || typeof node !== 'object') return;
  const kids = node.contents || [];
  if (node.section && kids.length === 1 && kids[0]?.page === 'Overview') {
    fail(`Overview-only section ${[...trail, node.section].join(' > ')} should be a sidebar page`);
  }
  const nextTrail = node.section ? [...trail, node.section] : trail;
  for (const child of kids) assertNoOverviewOnlySections(child, nextTrail);
}

function assertIndexSignatureParamsExpanded(pages) {
  const endpoint = pages.find((page) => page.relativePath === 'voxengine/endpoint.mdx');
  if (!endpoint) {
    fail('endpoint.mdx is missing');
  } else if (
    !endpoint.contents.includes('remoteParticipantId') ||
    !endpoint.contents.includes('ParticipantReceiveParameters')
  ) {
    fail('endpoint.mdx: manageEndpoint does not expand the ReceiveParameters index signature');
  }

  const conference = pages.find((page) => page.relativePath === 'voxengine/conference.mdx');
  if (!conference) {
    fail('conference.mdx is missing');
  } else if (
    !conference.contents.includes('receiveParameters') ||
    !conference.contents.includes('remoteParticipantId')
  ) {
    fail('conference.mdx: add() does not expand EndpointParameters.receiveParameters');
  }
}

function assertScenarioGlobalsPage(pages, referenceModel) {
  const relativePath = `voxengine/${SCENARIO_GLOBALS_SLUG}.mdx`;
  const page = pages.find((entry) => entry.relativePath === relativePath);
  if (!page) {
    fail(`${relativePath} is missing`);
    return;
  }
  for (const name of ['setTimeout', 'uuidgen', 'require', 'VoxMediaUnit']) {
    if (!page.contents.includes(name)) {
      fail(`${relativePath}: missing ${name}`);
    }
  }
  const navPaths = collectNavPaths(referenceModel.navigation);
  if (!navPaths.has(`docs/pages/api-reference/${relativePath}`)) {
    fail(`${relativePath} is missing from generated navigation`);
  }
}

async function main() {
  const referenceConfig = loadReferenceConfig(CONFIG_PATH);
  const docsYml = loadYaml(DOCS_YML);
  const ir = parseVoxEngineTypings(DTS_PATH);
  const referenceModel = buildReferenceModel(ir, referenceConfig);
  const { pages } = renderVoxEngineMdx(ir, referenceModel);
  componentHeadingPages = new Set((referenceConfig.pages || []).filter((p) => p.componentHeadingAnchors).map((p) => referenceModel.symbols.get(p.symbol)?.pagePath));

  assertNoDeniedVoxEnginePathsOnDisk();
  assertNamespaceConstantsRendered(ir, pages);
  assertNoOverviewOnlySections(referenceModel.navigation);
  assertIndexSignatureParamsExpanded(pages);
  assertScenarioGlobalsPage(pages, referenceModel);
  assertNoUnreviewedVendorHits(ir);
  assertGeneratedPagesHideVendors(pages);
  assertNoUncategorizedVoxEngineSymbols(referenceConfig, referenceModel);
  assertConsolidatedPagesInNav(referenceConfig, referenceModel);
  assertNavigationPathsExist(referenceModel);
  assertGeneratedApiLinksInNav(pages, referenceModel);
  assertNoExternalVoximplantDocLinks(pages);
  assertPublicRedirects(referenceModel, docsYml);
  assertEmptyTypePages(referenceConfig, pages, referenceModel);
  assertNoVisibleProviderTodos(pages);
  assertMdxInlineCodeIsJsxSafe(pages);
  assertRawEventLiteralsHidden(pages);
  assertNoInlineCodeLinks(pages);
  assertGeneratedFragmentsResolve(pages);
  assertTabAnchorMapsAreConsistent(pages);
  await assertMdxCompiles(pages);

  if (errors.length > 0) {
    console.error(`VoxEngine generated output validation failed with ${errors.length} issue(s):`);
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }

  console.log(`VoxEngine generated output validation passed for ${pages.length} page(s).`);
}

main();
