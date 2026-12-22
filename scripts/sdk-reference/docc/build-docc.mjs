#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createResolver } from '../lib/links.mjs';
import { renderSwiftSignature, extractParameterType } from './swift-signature.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const output = path.join(repo, 'fern/docs/pages/api-reference/iossdk');
const input = path.join(here, 'input/ios.json');
const dataset = JSON.parse(fs.readFileSync(input, 'utf8'));
const modules = { VoximplantCore: 'core', VoximplantCalls: 'calls', VoximplantVideoEffects: 'videoeffects' };
const sectionTitles = { core: 'Core', calls: 'Calls', videoeffects: 'VideoEffects' };
const sectionIcons = {
  core: 'fa-duotone fa-cube',
  calls: 'fa-duotone fa-phone',
  videoeffects: 'fa-duotone fa-wand-magic-sparkles',
};
const appleViewURL = 'https://developer.apple.com/documentation/swiftui/view';
const IOS_KIND_ICONS = {
  class: './docs/assets/sdk-icons/class.svg',
  protocol: './docs/assets/sdk-icons/interface.svg',
  enum: './docs/assets/sdk-icons/enum.svg',
  struct: './docs/assets/sdk-icons/class.svg',
};
const IOS_FOLDER_ICONS = {
  Classes: 'fa-duotone fa-cube',
  Protocols: 'fa-duotone fa-brackets-curly',
  Enumerations: 'fa-duotone fa-list-ol',
  Structures: 'fa-duotone fa-cube',
  'Global declarations': 'fa-duotone fa-folder',
};
function applyIosNavigationIcons(navigation) {
  const kindByPath = new Map();
  for (const group of groups.values()) {
    const kind = docs.get(group.groupID)?.variants.swift.metadata.symbolKind;
    if (kind) kindByPath.set(`docs/pages/api-reference/iossdk/${group.relative}.mdx`, kind);
  }
  function visit(node, nested) {
    if (node.section) {
      if (nested && !node.icon) node.icon = IOS_FOLDER_ICONS[node.section] || 'fa-duotone fa-folder';
      node.contents = (node.contents || []).map(child => visit(child, true));
      return node;
    }
    if (!node.page || node.icon) return node;
    if (node.page === 'Overview' && node.slug === 'overview') {
      node.icon = nested ? 'fa-duotone fa-book-open' : 'fa-duotone fa-list-check';
      return node;
    }
    const kind = kindByPath.get(node.path) || (node.page === 'VIDeviceType' ? 'enum' : undefined);
    node.icon = IOS_KIND_ICONS[kind] ?? 'fa-duotone fa-file-lines';
    return node;
  }
  visit(navigation, false);
  return navigation;
}
const docs = new Map(dataset.documents.map(document => [document.id, document]));
const groups = new Map();
const symbols = [];
const symbolByID = new Map();
const anchors = new Map();
const unsupported = new Set();
const checkOnly = process.argv.includes('--check');
const differences = [];
const expectedFiles = new Set();
const hash = text => crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
const escape = value => String(value || '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('{', '&#123;').replaceAll('}', '&#125;');
const code = value => `\`\`${String(value || '').replaceAll('`', '&#96;')}\`\``;
const segment = value => String(value).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
const parentID = id => id.slice(0, id.lastIndexOf('/'));
const swift = document => document.variants.swift;
const declarations = document => (swift(document).primaryContentSections || [])
  .filter(section => section.kind === 'declarations').flatMap(section => section.declarations || []);
const swiftDeclaration = declaration => !declaration.languages?.length || declaration.languages.includes('swift');
const inheritedSwiftUI = document => document && swift(document).metadata.extendedModule?.startsWith('SwiftUI');
const legacyAliases = new Map();
const excluded = new Map();

for (const document of docs.values()) {
  const variant = swift(document);
  const topicIDs = variant.topicSections?.flatMap(section => section.identifiers || []) || [];
  if (inheritedSwiftUI(document)) excluded.set(document.id, { reason: 'inherited-swiftui-member' });
  else if (variant.metadata.role === 'collectionGroup' && topicIDs.length && topicIDs.every(id => inheritedSwiftUI(docs.get(id)))) {
    excluded.set(document.id, { reason: 'inherited-swiftui-collection', url: appleViewURL });
  } else {
    const signatures = declarations(document);
    if (!signatures.length || signatures.some(swiftDeclaration)) continue;
    // DocC publishes the Objective-C device enum as a separate canonical record.
    // Swift imports it as VIAudioDevice.VIDeviceType with lowercased case names.
    const legacy = document.id.match(/^(.*\/VoximplantCore)\/VIDeviceType(?:\/VIDeviceType(\w+))?$/);
    const enumCase = legacy?.[2];
    const counterpart = legacy && `${legacy[1]}/VIAudioDevice/VIDeviceType${enumCase ? `/${enumCase[0].toLowerCase()}${enumCase.slice(1)}` : ''}`;
    if (counterpart && docs.has(counterpart) && declarations(docs.get(counterpart)).some(swiftDeclaration)) {
      legacyAliases.set(document.id, counterpart);
    } else excluded.set(document.id, { reason: 'objective-c-only' });
  }
}
const published = dataset.documents.filter(document => !excluded.has(document.id) && !legacyAliases.has(document.id));

function layout(document) {
  const suffix = document.id.split(`/documentation/${document.module}`)[1] || '';
  const top = suffix.split('/').filter(Boolean)[0];
  const groupID = document.id.split(`/documentation/${document.module}`)[0] + `/documentation/${document.module}${top ? `/${top}` : ''}`;
  const relative = `${modules[document.module]}/${top ? segment(top) : 'overview'}`;
  return { groupID, relative, route: `/api-reference/iossdk/${relative}`, anchor: `symbol-${hash(document.id)}` };
}
function sourceAliases(document) {
  const aliases = Object.values(document.variants).map(variant => variant.metadata.externalID);
  for (const sourcePath of document.paths) {
    const old = `/docs/references/ios_v3/${modules[document.module]}${sourcePath}`;
    aliases.push(old, `${old}/`);
    for (const language of ['swift', 'objc']) aliases.push(`${old}?language=${language}`, `${old}/?language=${language}`);
  }
  return aliases.filter(Boolean);
}
const oldAnchorAliases = new Map();
for (const document of published) {
  const page = layout(document);
  if (!groups.has(page.groupID)) groups.set(page.groupID, { ...page, documents: [] });
  groups.get(page.groupID).documents.push(document);
  const url = page.route + (document.id === page.groupID ? '' : `#${page.anchor}`);
  const aliases = new Set(sourceAliases(document));
  const symbol = { id: document.id, url, aliases: [...aliases], sourceURL: document.sourceURL };
  symbols.push(symbol); symbolByID.set(document.id, symbol);
  if (!anchors.has(page.route)) anchors.set(page.route, new Set());
  if (anchors.get(page.route).has(page.anchor)) throw new Error(`Duplicate canonical anchor: ${url}`);
  anchors.get(page.route).add(page.anchor);
}
for (const [legacyID, swiftID] of legacyAliases) {
  const original = docs.get(legacyID);
  const symbol = symbolByID.get(swiftID);
  symbol.aliases = [...new Set([...symbol.aliases, legacyID, ...sourceAliases(original)])];
  const oldPage = layout(original);
  oldAnchorAliases.set(swiftID, oldPage.anchor);
}
symbols.push({ id: 'references.ios_v3', url: '/api-reference/iossdk/overview', aliases: ['/docs/references/ios_v3', '/api-reference/iossdk'] });
const guideSymbols = ['ios', 'android', 'web'].map(platform => ({ id: `guide:${platform}`, url: `/sdk/${platform === 'ios' ? 'i-os-and-mac-os' : platform}/getting-started`, aliases: [`/docs/getting-started/platform/${platform}`] }));
guideSymbols.push(...['android-migration-guide', 'web-sdk-migration-guide'].map(name => ({ id: `guide:${name}`, url: `/sdk/migration-and-authorization/${name}`, aliases: [`/docs/guides/sdk/${name}`] })));
guideSymbols.push(
  { id: 'guide:ios:connect', url: '/sdk/i-os-and-mac-os/getting-started#connect-and-log-in', aliases: ['/docs/getting-started/platform/ios#connect-to-the-voximplant-cloud-and-log-in'] },
  { id: 'guide:authorization-onetimekey', url: '/api-reference/management-api/authorization', aliases: ['/docs/guides/sdk/authorization-onetimekey'] },
);
const externalReferences = Object.create(null);
for (const [id, details] of excluded) externalReferences[id] = { url: details.url ?? null, reason: details.reason };
for (const language of ['swift', 'occ']) for (const [id, reference] of Object.entries(dataset.references[language] || {})) {
  if (symbolByID.has(id) || legacyAliases.has(id) || excluded.has(id)) continue;
  if (reference.type === 'unresolvable') externalReferences[id] = { url: null, reason: 'upstream-unresolvable-external-symbol' };
  else if (reference.url?.startsWith('https://')) externalReferences[id] = reference.url;
  else if (reference.url?.startsWith('/documentation/') && !id.includes('/documentation/Voximplant')) externalReferences[id] = `https://developer.apple.com${reference.url}`;
}
externalReferences['doc://com.voximplant.VoximplantCalls/7SwiftUI4ViewP'] = appleViewURL;
const resolver = createResolver([...symbols, ...guideSymbols], { caseInsensitiveAliases: true, legacyReferencePrefixes: ['/docs/references/ios_v3'], externalReferences });
const knownAliases = new Set(symbols.flatMap(symbol => [symbol.id, ...(symbol.aliases || [])]));

function linked(id, document, context, label, codeLabel = false, plainFallback = false) {
  const reference = dataset.references.swift[id] || dataset.references.occ?.[id];
  const text = label || reference?.title || docs.get(id)?.variants.swift.metadata.title || id;
  const target = resolver.resolve(id, document.id, `swift:${context}`);
  // DocC itself marks some Foundation/Swift symbols unresolvable. Keep the
  // spelling visible and the explicit external classification in the audit.
  const linkLabel = codeLabel ? code(text) : escape(text).replaceAll('[', '\\[').replaceAll(']', '\\]');
  return target ? `[${linkLabel}](${target})` : plainFallback ? escape(text) : code(text);
}
function inline(items, document, context) {
  return (items || []).map(item => {
    if (item.type === 'text') return escape(item.text);
    if (item.type === 'codeVoice') return code(item.code);
    if (item.type === 'reference') return linked(item.identifier, document, context, item.overridingTitle);
    if (item.type === 'emphasis' || item.type === 'strong') {
      const marker = item.type === 'emphasis' ? '*' : '**';
      return marker + inline(item.inlineContent, document, context) + marker;
    }
    unsupported.add(`inline:${item.type}`); return escape(item.text || item.code || '');
  }).join('');
}
function blocks(items, document, context) {
  return (items || []).map(item => {
    if (item.type === 'paragraph') return inline(item.inlineContent, document, context);
    if (item.type === 'heading') return /^(Overview|Discussion)$/i.test(item.text) ? '' : `**${escape(item.text)}**`;
    if (item.type === 'aside') {
      const content = blocks(item.content, document, context);
      if (item.name === 'Throws') return `**Throws**\n\n${content}`;
      const callout = { important: 'Warning', warning: 'Warning', tip: 'Tip', experiment: 'Info' }[item.style] || 'Note';
      return `<div className="sdk-reference-callout">\n\n<${callout}>\n\n${content}\n\n</${callout}>\n\n</div>`;
    }
    if (item.type === 'unorderedList' || item.type === 'orderedList') return (item.items || []).map((entry, index) => `${item.type === 'orderedList' ? `${index + 1}.` : '-'} ${blocks(entry.content, document, context).replaceAll('\n', '\n  ')}`).join('\n');
    if (item.type === 'codeListing') return `\`\`\`${item.syntax || 'swift'}\n${(item.code || []).join('\n')}\n\`\`\``;
    unsupported.add(`block:${item.type}`); return escape(item.text || '');
  }).filter(Boolean).join('\n\n');
}
function topic(id, document, context) {
  const reference = dataset.references.swift[id];
  const fragments = reference?.fragments || [];
  const nameIndex = fragments.findIndex(fragment => fragment.kind === 'identifier');
  let declaration;
  if (nameIndex < 0) declaration = linked(id, document, context);
  else {
    declaration = codeSegment(fragments.slice(0, nameIndex).map(token => token.text).join(''))
      + linked(id, document, context, fragments[nameIndex].text)
      + codeSegment(fragments.slice(nameIndex + 1).map(token => token.text).join(''));
  }
  const summary = inline(reference?.abstract, document, `${context}:abstract`).trim();
  return summary ? `- ${declaration}\n\n  ${summary.replaceAll('\n', '\n  ')}` : `- ${declaration}`;
}
function codeSegment(text) {
  const trimmed = text.trim();
  return trimmed ? text.replace(trimmed, () => code(trimmed)) : text;
}

function signature(tokens, document, context, options) {
  return renderSwiftSignature(tokens, token => {
    const target = token.identifier || (knownAliases.has(token.preciseIdentifier) ? token.preciseIdentifier : null);
    if (!target || target === document.id) return null;
    return resolver.resolve(target, document.id, `swift:${context === 'declaration' && !token.identifier ? 'declaration-precise' : context}`);
  }, options);
}

function parameterType(tokens, name) {
  return extractParameterType(tokens, name);
}
function versionedAvailability(platforms) {
  return (platforms || []).flatMap(platform => {
    const details = [
      platform.introducedAt && `${platform.introducedAt}+`,
      platform.deprecatedAt ? `(deprecated ${platform.deprecatedAt})` : platform.deprecated && '(deprecated)',
      platform.unavailable && '(unavailable)',
      platform.beta && '(beta)',
    ].filter(Boolean);
    return details.length ? [`${escape(platform.name)} ${escape(details.join(' '))}`] : [];
  });
}
function sectionContent(document, { summaryFirst = false, omitSignature = false, inlineSignature = false } = {}) {
  const variant = swift(document);
  const signatures = declarations(document).filter(swiftDeclaration);
  const parts = [`{/* sdk-symbol:${hash(document.id)} language:swift */}`];
  const summary = variant.abstract && inline(variant.abstract, document, 'abstract');
  if (summaryFirst && summary) parts.push(summary);
  for (const declaration of signatures) {
    if (omitSignature) continue;
    const text = signature(declaration.tokens, document, 'declaration', { multiline: !inlineSignature });
    const compact = inlineSignature ? ' sdk-reference-signature-compact' : '';
    const required = typeof variant.metadata.required === 'boolean' ? ` data-required="${variant.metadata.required}"` : '';
    parts.push(`<div className="sdk-reference-signature sdk-reference-swift${compact}"${required}>\n\n${text}\n\n</div>`);
  }
  if (!summaryFirst && summary) parts.push(summary);
  if (variant.deprecationSummary) parts.push(`<div className="sdk-reference-callout">\n\n<Warning>\n\n**Deprecated**\n\n${blocks(variant.deprecationSummary, document, 'deprecation')}\n\n</Warning>\n\n</div>`);
  const availability = versionedAvailability(variant.metadata.platforms);
  if (availability.length) parts.push(`**Availability:** ${availability.join(', ')}`);
  for (const section of variant.primaryContentSections || []) {
    if (section.kind === 'declarations') continue;
    if (section.kind === 'content') parts.push(blocks(section.content, document, 'discussion'));
    else if (section.kind === 'parameters') {
      parts.push('**Parameters**');
      for (const parameter of section.parameters || []) {
        const context = `parameter:${parameter.name}`;
        const types = signatures.map(declaration => parameterType(declaration.tokens, parameter.name)).filter(tokens => tokens.length);
        const type = types.length ? ` <span className="sdk-reference-field-type">${signature(types[0], document, `${context}:type`, { multiline: false, highlight: false }).trim()}</span>` : '';
        const description = blocks(parameter.content, document, context);
        parts.push(`<div className="sdk-reference-field sdk-reference-swift-field">\n\n**${escape(parameter.name)}**${type}\n\n${description}\n\n</div>`);
      }
    } else if (section.kind === 'returns') parts.push(`**Returns**\n\n${blocks(section.content, document, 'returns')}`);
    else unsupported.add(`section:${section.kind}`);
  }
  for (const section of variant.seeAlsoSections || []) {
    const links = section.identifiers.filter(id => !excluded.has(id)).map(id => linked(id, document, `seeAlsoSections:${section.title}`));
    if (links.length) parts.push(`**${escape(section.title || 'See also')}** ${links.join(', ')}`);
  }
  return parts.filter(Boolean).join('\n\n');
}

const anchor = id => `<a className="sdk-reference-anchor" id="${id}" />`;
const heading = (level, title) => `${'#'.repeat(level)} ${title}`;

function crossPageTopics(document, level) {
  if (swift(document).metadata.symbolKind === 'module') return [];
  const route = layout(document).route;
  const parts = [];
  for (const section of swift(document).topicSections || []) {
    const targets = section.identifiers.filter(id => !excluded.has(id)
      && symbolByID.get(legacyAliases.get(id) || id)?.url.split('#')[0] !== route);
    if (targets.length) parts.push(heading(level, escape(section.title)), '<div className="sdk-reference-index">',
      ...targets.map(id => topic(id, document, `topicSections:${section.title}`)), '</div>');
  }
  return parts;
}

function relationships(document, level) {
  const sections = swift(document).relationshipsSections || [];
  if (!sections.length) return [];
  return [heading(level, 'Relationships'), ...sections.map(section => {
    const links = section.identifiers.map(id => linked(id, document, `relationshipsSections:${section.title}`, undefined, false, true));
    return `**${escape(section.title)}:** ${links.join(', ')}`;
  })];
}

function memberTitle(document) {
  const { title, fragments, symbolKind } = swift(document).metadata;
  if (symbolKind === 'case') return escape(fragments?.find(fragment => fragment.kind === 'identifier')?.text || title);
  return escape(title);
}
const categories = ['Values', 'Initializers', 'Properties', 'Methods', 'Operators', 'Types', 'Default Implementations'];
const kindCategory = { case: 'Values', class: 'Types', enum: 'Types', protocol: 'Types', struct: 'Types', init: 'Initializers', property: 'Properties', method: 'Methods', op: 'Operators' };
const childrenByOwner = new Map();
const implementationOwner = new Map();
const compactDefaults = new Set();
for (const document of published) {
  if (swift(document).metadata.role !== 'collectionGroup') continue;
  for (const section of swift(document).topicSections || []) for (const id of section.identifiers || []) {
    if (!symbolByID.has(id) || parentID(id) !== parentID(document.id)) continue;
    implementationOwner.set(id, document.id);
    const member = swift(docs.get(id));
    if (member.metadata.extendedModule === 'Swift' && member.metadata.externalID?.includes('::SYNTHESIZED::')
      && member.abstract?.[0]?.text === 'Inherited from ') compactDefaults.add(id);
  }
}
for (const document of published) {
  if (layout(document).groupID === document.id) continue;
  const owner = implementationOwner.get(document.id) || parentID(document.id);
  if (!childrenByOwner.has(owner)) childrenByOwner.set(owner, []);
  childrenByOwner.get(owner).push(document);
}

function memberGroups(owner, level) {
  const children = childrenByOwner.get(owner.id) || [];
  if (swift(owner).metadata.role === 'collectionGroup') {
    const compact = children.filter(document => compactDefaults.has(document.id));
    const documented = children.filter(document => !compactDefaults.has(document.id));
    const entries = compact.map(document => {
      const id = layout(document).anchor;
      const inherited = swift(document).abstract.find(item => item.type === 'codeVoice')?.code;
      return [
        `{/* sdk-symbol:${hash(document.id)} language:swift */}`,
        `<span className="sdk-reference-anchor" id="${id}">${escape(inherited || swift(document).metadata.title)}</span>`,
      ].join('\n');
    });
    return [...documented.flatMap(document => documentContent(document, level)),
      ...(entries.length ? [entries.join('\n\n')] : [])];
  }
  const grouped = new Map(categories.map(category => [category, []]));
  for (const document of children) {
    const metadata = swift(document).metadata;
    const category = metadata.role === 'collectionGroup' ? 'Default Implementations' : kindCategory[metadata.symbolKind];
    if (!category) { unsupported.add(`member:${metadata.symbolKind || metadata.role}`); continue; }
    grouped.get(category).push(document);
  }
  return [...grouped].flatMap(([category, docs]) => docs.length
    ? [heading(level, category), ...docs.flatMap(document => documentContent(document, level + 1))]
    : []);
}

function documentContent(document, level) {
  const page = layout(document);
  const parts = [anchor(page.anchor)];
  const oldAnchor = oldAnchorAliases.get(document.id);
  if (oldAnchor) parts.push(anchor(oldAnchor));
  if (swift(document).metadata.symbolKind === 'case') {
    const title = memberTitle(document);
    // The compact declaration changes the native heading slug. Keep the
    // previous readable fragment alongside the stable symbol hash.
    parts.push(anchor(title.toLowerCase()));
    const tokens = declarations(document).filter(swiftDeclaration)[0]?.tokens || swift(document).metadata.fragments;
    const declaration = signature(tokens, document, 'declaration', { multiline: false });
    const row = [
      ...parts,
      heading(level, declaration),
      sectionContent(document, { omitSignature: true }),
    ];
    return [`<div className="sdk-reference-enum-case sdk-reference-swift">\n\n${row.join('\n\n')}\n\n</div>`];
  }
  if (level) parts.push(heading(level, memberTitle(document)));
  const childLevel = level ? level + 1 : 2;
  const { symbolKind } = swift(document).metadata;
  if (symbolKind === 'module') {
    const descriptions = {
      VoximplantCore: 'Core provides access to the Voximplant Cloud, including connection, authentication, and push notification settings.',
      VoximplantCalls: 'Calls provides APIs for voice and video calls, conferencing, and media streams.',
      VoximplantVideoEffects: 'VideoEffects provides background blur, background replacement, and local video frame processing.',
    };
    const description = descriptions[document.module];
    if (!description) throw new Error(`Missing module description for ${document.module}`);
    parts.push(description);
  }
  return [...parts, sectionContent(document, {
    summaryFirst: !level,
    inlineSignature: symbolKind === 'property',
  }), ...crossPageTopics(document, childLevel), ...memberGroups(document, childLevel), ...relationships(document, childLevel)];
}

function write(destination, text) {
  expectedFiles.add(destination);
  if (checkOnly) {
    if (!fs.existsSync(destination) || fs.readFileSync(destination, 'utf8') !== text) differences.push(path.relative(repo, destination));
  } else {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, text);
  }
}
const pageFiles = [];
const routeSet = new Set();
for (const group of [...groups.values()].sort((a, b) => a.relative.localeCompare(b.relative))) {
  if (routeSet.has(group.route)) throw new Error(`Duplicate page route: ${group.route}`);
  routeSet.add(group.route);
  const parent = group.documents.find(document => document.id === group.groupID);
  if (!parent) throw new Error(`Missing DocC parent page ${group.groupID}`);
  const header = ['---', `title: ${JSON.stringify(swift(parent).metadata.title)}`, `subtitle: ${JSON.stringify(`${parent.module} · iOS SDK v3`)}`, '---', '', '{/* Generated by scripts/sdk-reference/docc/build-docc.mjs. Do not edit. */}', ''];
  header.push(...documentContent(parent, 0));
  const destination = path.join(output, `${group.relative}.mdx`);
  const text = `${header.join('\n\n').replace(/\n{4,}/g, '\n\n\n')}\n`;
  write(destination, text);
  pageFiles.push({ route: group.route, path: path.relative(repo, destination).replaceAll('\\', '/'), symbols: group.documents.length, bytes: Buffer.byteLength(text), cohort: parent.cohort });
}
const compatibilityPages = [];
for (const [oldID, swiftID] of legacyAliases) {
  const page = layout(docs.get(oldID));
  if (page.groupID !== oldID) continue;
  const canonical = symbolByID.get(swiftID);
  const children = [...legacyAliases].filter(([id]) => parentID(id) === oldID);
  const parts = ['---', `title: ${JSON.stringify(swift(docs.get(oldID)).metadata.title)}`, '---', '', '{/* Generated by scripts/sdk-reference/docc/build-docc.mjs. Do not edit. */}', ''];
  parts.push(`See [VIAudioDevice.VIDeviceType](${canonical.url}) for the Swift declaration.`);
  for (const [oldCase, swiftCase] of children) {
    parts.push(anchor(layout(docs.get(oldCase)).anchor), `[${memberTitle(docs.get(swiftCase))}](${symbolByID.get(swiftCase).url})`);
  }
  const destination = path.join(output, `${page.relative}.mdx`);
  const text = `${parts.join('\n\n')}\n`;
  write(destination, text);
  const file = path.relative(repo, destination).replaceAll('\\', '/');
  pageFiles.push({ route: page.route, path: file, symbols: 0, bytes: Buffer.byteLength(text), cohort: 'compatibility' });
  compatibilityPages.push({ module: docs.get(oldID).module, page: 'VIDeviceType', path: file.replace(/^fern\//, ''), slug: page.relative.split('/').at(-1), hidden: true });
}
const overview = `---\ntitle: iOS SDK v3 Reference\nsubtitle: API reference for the Voximplant Apple SDK\n---\n\nThe Apple SDK provides Core connectivity and authentication, Calls audio and video APIs, and VideoEffects for background blur, background replacement, and local video frame processing.\n\n- [Core](/api-reference/iossdk/core/overview)\n- [Calls](/api-reference/iossdk/calls/overview)\n- [VideoEffects](/api-reference/iossdk/videoeffects/overview)\n- [Changelog](/api-reference/iossdk/changelog)\n\nSee the [iOS and macOS quickstart](/sdk/i-os-and-mac-os/getting-started) to get started.\n`;
write(path.join(output, 'overview.mdx'), overview);
const navigation = { section: 'iOS SDK v3', slug: 'iossdk', collapsed: true, contents: [{ page: 'Overview', path: 'docs/pages/api-reference/iossdk/overview.mdx', slug: 'overview', icon: 'fa-duotone fa-list-check' }] };
for (const [module, folder] of Object.entries(modules)) {
  const moduleGroups = [...groups.values()].filter(group => group.relative.startsWith(`${folder}/`));
  if (!moduleGroups.length) continue;
  const entries = [{ page: 'Overview', path: `docs/pages/api-reference/iossdk/${folder}/overview.mdx`, slug: 'overview' }];
  for (const [kind, title] of [['class', 'Classes'], ['protocol', 'Protocols'], ['enum', 'Enumerations'], ['struct', 'Structures']]) {
    const selected = moduleGroups.filter(group => docs.get(group.groupID)?.variants.swift.metadata.symbolKind === kind).sort((a, b) => docs.get(a.groupID).variants.swift.metadata.title.localeCompare(docs.get(b.groupID).variants.swift.metadata.title));
    if (selected.length) entries.push({ section: title, 'skip-slug': true, collapsed: true, contents: selected.map(group => ({ page: docs.get(group.groupID).variants.swift.metadata.title, path: `docs/pages/api-reference/iossdk/${group.relative}.mdx`, slug: group.relative.split('/').at(-1) })) });
  }
  const other = moduleGroups.filter(group => !['module', 'class', 'protocol', 'enum', 'struct'].includes(docs.get(group.groupID)?.variants.swift.metadata.symbolKind));
  if (other.length) entries.push({ section: 'Global declarations', 'skip-slug': true, collapsed: true, contents: other.map(group => ({ page: docs.get(group.groupID).variants.swift.metadata.title, path: `docs/pages/api-reference/iossdk/${group.relative}.mdx`, slug: group.relative.slice(folder.length + 1) })) });
  for (const { module: compatibilityModule, ...page } of compatibilityPages) if (compatibilityModule === module) entries.push(page);
  const section = sectionTitles[folder];
  if (!section) throw new Error(`Missing section title for ${folder}`);
  const moduleSection = { section, slug: folder };
  if (sectionIcons[folder]) moduleSection.icon = sectionIcons[folder];
  moduleSection.collapsed = true;
  moduleSection.contents = entries;
  navigation.contents.push(moduleSection);
}
applyIosNavigationIcons(navigation);
const report = {
  schemaVersion: 1,
  platform: 'ios',
  navigation,
  symbols,
  legacyAliases: [...legacyAliases].map(([id, canonicalID]) => ({ id, canonicalID })),
  compactDefaults: [...compactDefaults],
  exclusions: [...excluded].map(([id, details]) => ({ id, sourceURL: docs.get(id).sourceURL, ...details })),
  edges: resolver.edges,
  pages: pageFiles,
  stats: { sourceDocuments: docs.size, generatedPages: pageFiles.length + 1, variants: published.length, legacyAliases: legacyAliases.size, excludedDocuments: excluded.size, resolvedEdges: resolver.edges.filter(edge => edge.status === 'resolved').length, externalEdges: resolver.edges.filter(edge => edge.status === 'external').length, unresolvedEdges: resolver.edges.filter(edge => edge.status === 'unresolved').length },
  unsupported: [...unsupported],
  provenance: { ...dataset.provenance, inputSha256: crypto.createHash('sha256').update(fs.readFileSync(input)).digest('hex') },
};
write(path.join(here, 'reports/ios.json'), `${JSON.stringify(report, null, 2)}\n`);
function findStale(directory) {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) findStale(file);
    else if (entry.name.endsWith('.mdx') && !expectedFiles.has(file) && fs.readFileSync(file, 'utf8').includes('Generated by scripts/sdk-reference/docc/build-docc.mjs')) {
      if (checkOnly) differences.push(path.relative(repo, file));
      else fs.unlinkSync(file);
    }
  }
}
findStale(output);
console.log(JSON.stringify({ ...report.stats, unsupported: [...unsupported], largestPages: [...pageFiles].sort((a, b) => b.bytes - a.bytes).slice(0, 3) }));
if (differences.length) console.error(`Generated DocC files differ: ${differences.join(', ')}`);
if (unsupported.size || report.stats.unresolvedEdges || differences.length) process.exitCode = 1;
